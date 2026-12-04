"""Verify live end-to-end Carbon Harbor read-only MCP & Entra trust boundary from both deployed Hermes Sandboxes."""
from __future__ import annotations

import json
import pathlib
import sys

from azure.containerapps.sandbox import SandboxGroupClient, endpoint_for_region
from azure.identity import AzureCliCredential

CARBON_HARBOR_BASE = "https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io"
CARBON_HARBOR_SCOPE = "api://f866203d-e1fd-4b6c-a1a9-82577baf7c18/access_as_user"

REMOTE_SCRIPT = r"""
import asyncio, json, os, sys
sys.path.insert(0, os.getenv("AUTOPILOTS_APPLICATION_ROOT", "/app"))
import httpx
from autopilots_identity.tokens import AgentIdentityTokenProvider

BASE = sys.argv[1]
SCOPE = sys.argv[2]
WORKER = sys.argv[3]

async def run():
    provider = AgentIdentityTokenProvider.from_environment()
    token = await provider.get_agent_user_token(SCOPE)
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    results = {"worker": WORKER, "apiChecks": {}, "mcpChecks": {}}

    async with httpx.AsyncClient(timeout=45.0) as client:
        me = await client.get(f"{BASE}/api/me", headers=headers)
        results["apiChecks"]["GET /api/me"] = {"status": me.status_code, "body": me.json() if me.status_code == 200 else me.text[:200]}

        pf = await client.get(f"{BASE}/api/portfolio", params={"importer": "importer-a"}, headers=headers)
        pf_body = pf.json() if pf.status_code == 200 else pf.text[:200]
        results["apiChecks"]["GET /api/portfolio"] = {
            "status": pf.status_code,
            "shipments": len(pf_body.get("shipments", [])) if isinstance(pf_body, dict) else None,
        }

        gr = await client.get(f"{BASE}/api/growth", params={"importer": "importer-a"}, headers=headers)
        gr_body = gr.json() if gr.status_code == 200 else gr.text[:200]
        results["apiChecks"]["GET /api/growth"] = {
            "status": gr.status_code,
            "signals": len((gr_body.get("catalog") or {}).get("signals", [])) if isinstance(gr_body, dict) else None,
        }

        post_shp = await client.post(f"{BASE}/api/shipments", params={"importer": "importer-a"}, headers=headers, json={})
        results["apiChecks"]["POST /api/shipments"] = {"status": post_shp.status_code}

        post_fin = await client.post(f"{BASE}/api/declaration/finance", params={"importer": "importer-a"}, headers=headers, json={})
        results["apiChecks"]["POST /api/declaration/finance"] = {"status": post_fin.status_code}

        post_scan = await client.post(f"{BASE}/api/growth/scan", params={"importer": "importer-a"}, headers=headers, json={})
        results["apiChecks"]["POST /api/growth/scan"] = {"status": post_scan.status_code}

        # Verify loopback MCP proxy -> private-mcp Sandbox carbon-harbor server
        proxy_health = await client.get("http://127.0.0.1:18081/health")
        results["mcpChecks"]["proxyHealth"] = proxy_health.json()

        init_req = {
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "verify", "version": "1.0"}},
        }
        mcp_headers = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
        init_res = await client.post("http://127.0.0.1:18081/servers/carbon-harbor", headers=mcp_headers, json=init_req)
        results["mcpChecks"]["initializeStatus"] = init_res.status_code
        session_id = init_res.headers.get("mcp-session-id")
        if session_id:
            mcp_headers = {**mcp_headers, "mcp-session-id": session_id}
            await client.post(
                "http://127.0.0.1:18081/servers/carbon-harbor",
                headers=mcp_headers,
                json={"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}},
            )

        list_req = {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}
        list_res = await client.post("http://127.0.0.1:18081/servers/carbon-harbor", headers=mcp_headers, json=list_req)
        results["mcpChecks"]["toolsListStatus"] = list_res.status_code
        raw_list = list_res.text
        tool_names = []
        for line in raw_list.splitlines():
            payload_str = line[5:].strip() if line.startswith("data:") else line.strip()
            if payload_str.startswith("{"):
                try:
                    parsed = json.loads(payload_str)
                    tools = (parsed.get("result") or {}).get("tools") or []
                    tool_names.extend(t["name"] for t in tools if isinstance(t, dict) and "name" in t)
                except ValueError:
                    pass
        results["mcpChecks"]["tools"] = tool_names

        call_tool = "list_open_compliance_gaps" if WORKER == "hermes" else "list_actionable_growth_gaps"
        call_req = {
            "jsonrpc": "2.0", "id": 3, "method": "tools/call",
            "params": {"name": call_tool, "arguments": {"importer": "importer-a"}},
        }
        call_res = await client.post("http://127.0.0.1:18081/servers/carbon-harbor", headers=mcp_headers, json=call_req)
        results["mcpChecks"]["toolCall"] = {"tool": call_tool, "status": call_res.status_code, "preview": call_res.text[:500]}

    print(json.dumps(results, indent=2))

asyncio.run(run())
"""


def verify_worker(state_name: str) -> dict:
    root = pathlib.Path(__file__).resolve().parent.parent
    outputs = json.loads((root / ".local" / state_name / "apps" / "terraform-outputs.json").read_text(encoding="utf-8"))
    with AzureCliCredential(subscription=outputs["subscription_id"]) as cred:
        with SandboxGroupClient(
            endpoint_for_region(outputs["sandbox_location"]),
            cred,
            subscription_id=outputs["subscription_id"],
            resource_group=outputs["resource_group_name"],
            sandbox_group=outputs["sandbox_group_name"],
            audience="https://management.azuredevcompute.io/.default",
        ) as grp:
            sb = grp.get_sandbox_client(outputs["runtime_sandbox_id"])
            sb.ensure_running(timeout=180)
            sb.write_file("/tmp/verify_carbon_harbor_boundary.py", REMOTE_SCRIPT.encode("utf-8"), mode="0600")
            res = sb.exec(
                "sh -c 'set -a; "
                "eval $(python3 -c \"import json, shlex; cfg=json.load(open(\\\"/app/.sandbox-service.json\\\")); "
                "print(\\\" \\\".join(f\\\"{k}={shlex.quote(str(v))}\\\" for k,v in cfg[\\\"environment\\\"].items()))\"); "
                "set +a; "
                f"/app/.venv/bin/python /tmp/verify_carbon_harbor_boundary.py {CARBON_HARBOR_BASE} {CARBON_HARBOR_SCOPE} {state_name}'"
            )
            if res.exit_code != 0:
                raise RuntimeError(f"Verification failed for {state_name}: {res.stderr or res.stdout}")
            return json.loads(res.stdout)


def main() -> None:
    workers = sys.argv[1:] or ["hermes", "hermes2"]
    all_results = {}
    for worker in workers:
        print(f"=== Verifying {worker} ===", flush=True)
        result = verify_worker(worker)
        all_results[worker] = result
        print(json.dumps(result, indent=2), flush=True)
    # Enforce hard security assertions
    if "hermes" in all_results:
        c = all_results["hermes"]["apiChecks"]
        assert c["GET /api/portfolio"]["status"] == 200, "Barnacle must read /api/portfolio"
        assert c["GET /api/growth"]["status"] == 403, "Barnacle must be denied /api/growth (403)"
        assert c["POST /api/shipments"]["status"] == 403, "Barnacle must be denied POST /api/shipments (403)"
        assert c["POST /api/declaration/finance"]["status"] == 403, "Barnacle must be denied finance approval (403)"
    if "hermes2" in all_results:
        g = all_results["hermes2"]["apiChecks"]
        assert g["GET /api/growth"]["status"] == 200, "Albatross must read /api/growth"
        assert g["GET /api/portfolio"]["status"] == 200, "Albatross must read /api/portfolio supply status"
        assert g["POST /api/growth/scan"]["status"] == 403, "Albatross must be denied POST /api/growth/scan (403)"
        assert g["POST /api/declaration/finance"]["status"] == 403, "Albatross must be denied finance approval (403)"
    print("\nALL LIVE BOUNDARY ASSERTIONS PASSED!", flush=True)


if __name__ == "__main__":
    main()
