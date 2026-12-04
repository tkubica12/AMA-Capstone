"""Validate Carbon Harbor branded HTML widget templates embedded in Barnacle & Albatross Role Skills.

Runs self-contained inside AMA-Capstone (mirroring autopilots-on-azure's FragmentValidator and size
contracts) so Carbon Harbor owns its own Digital Worker artifacts independently of agent-demos.
"""

from __future__ import annotations

from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unittest

START = "<HTML_WIDGET_REQUEST>"
END = "</HTML_WIDGET_REQUEST>"
MAX_BYTES = 48_000
ACTION_ID = re.compile(r"^[a-z][a-z0-9_-]{0,31}$")
FORBIDDEN_TAGS = {
    "html", "head", "body", "script", "style", "meta", "base", "link", "iframe", "object", "embed",
}

ROOT = Path(__file__).resolve().parent.parent
SKILL_FILES = {
    "barnacle": ROOT / "blueprints" / "cbam-compliance-coordinator" / "skills" / "role" / "carbon-harbor-visual-ui" / "SKILL.md",
    "albatross": ROOT / "blueprints" / "cbam-commercial-scout" / "skills" / "role" / "carbon-harbor-visual-ui" / "SKILL.md",
}
REQUIRED_TOKENS = ("#061b2a", "#08283a", "#113247", "#244b64", "#e5f1f5", "#aec6d3", "#55b8f0", "#d99858")


class _FragmentValidator(HTMLParser):
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in FORBIDDEN_TAGS:
            raise ValueError(f"Widget HTML must be a fragment without <{tag}> elements.")
        for name, value in attrs:
            if name.startswith("on") or name in {"srcdoc", "formaction", "action", "target"}:
                raise ValueError("Widget HTML cannot contain inline handlers, navigation targets or form actions.")
            if name in {"src", "href", "xlink:href"} and not (
                name in {"href", "xlink:href"} and (value or "").startswith("#")
                or tag == "img" and name == "src" and (value or "").startswith("data:image/")
            ):
                raise ValueError("Widget HTML cannot reference external resources.")
            if name == "id" and (value or "").startswith("autopilot-"):
                raise ValueError("The autopilot- ID prefix belongs to the widget host.")

    handle_startendtag = handle_starttag


def extract_and_validate_skill_widget(skill_path: Path) -> dict:
    text = skill_path.read_text(encoding="utf-8")
    fence = "```text\n" + START
    start = text.index(fence) + len("```text\n") + len(START)
    end = text.index(END, start)
    raw = text[start:end]
    spec = json.loads(raw)
    if set(spec) - {"title", "html", "css", "javascript", "actions"}:
        raise ValueError("Unexpected keys in HTML widget request.")
    for field, limit, required in (("title", 100, True), ("html", 24_000, True), ("css", 8_000, False), ("javascript", 12_000, False)):
        val = spec.get(field, "")
        if not isinstance(val, str) or (required and not val.strip()) or len(val) > limit:
            raise ValueError(f"Invalid widget {field}.")
    if "</style" in spec.get("css", "").lower() or "</script" in spec.get("javascript", "").lower():
        raise ValueError("Widget CSS/JS cannot close containing elements.")
    _FragmentValidator().feed(spec["html"])
    actions = spec.get("actions", [])
    if not isinstance(actions, list) or not (1 <= len(actions) <= 5):
        raise ValueError("Widget must declare 1..5 actions.")
    seen = set()
    for action in actions:
        if set(action) != {"id", "label"} or not ACTION_ID.fullmatch(action["id"]) or action["id"] in seen:
            raise ValueError(f"Invalid widget action: {action!r}")
        seen.add(action["id"])
    if len(json.dumps(spec).encode("utf-8")) > MAX_BYTES:
        raise ValueError("Widget exceeds 48 KB limit.")
    return spec


class CarbonHarborWidgetTemplateTests(unittest.TestCase):
    def test_both_carbon_harbor_widget_templates_are_valid_and_use_carbon_harbor_palette(self) -> None:
        for role_name, skill_path in SKILL_FILES.items():
            with self.subTest(role=role_name):
                self.assertTrue(skill_path.is_file(), f"Missing skill file {skill_path}")
                validated = extract_and_validate_skill_widget(skill_path)

                self.assertLessEqual(len(validated["css"].encode("utf-8")), 2_500)
                for token in REQUIRED_TOKENS:
                    self.assertIn(token, validated["css"].lower(), f"Missing Carbon Harbor color token {token}")
                self.assertIn("tabular-nums", validated["css"])
                self.assertIn("<svg", validated["html"])
                self.assertIn("data-hermes-action", validated["html"])
                self.assertIn("data-widget-field", validated["html"])
                self.assertGreaterEqual(len(validated["actions"]), 2)

                # Also verify the proactive workiq-teams Adaptive Card JSON template parses cleanly
                text = skill_path.read_text(encoding="utf-8")
                card_start = text.index("```json\n") + len("```json\n")
                card_end = text.index("\n```", card_start)
                card = json.loads(text[card_start:card_end])
                self.assertIsInstance(card.get("body"), list)
                self.assertGreaterEqual(len(card["body"]), 4)
                self.assertTrue(any(a.get("type") == "Action.OpenUrl" for a in card.get("actions", [])))
                self.assertIn("NEVER", text)
                self.assertIn('contentType: "html"', text)


if __name__ == "__main__":
    unittest.main()
