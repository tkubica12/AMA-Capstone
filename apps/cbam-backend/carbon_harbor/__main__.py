import json
import logging
import os

import uvicorn

from .api import create_app
from .bootstrap import bootstrap
from .config import Config
from .ledger import checkpoint
from .runtime import Runtime

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("azure").setLevel(logging.WARNING)
logging.getLogger("httpx").setLevel(logging.WARNING)
config = Config.load()
runtime = Runtime(config)
if config.role == "bootstrap":
    bootstrap(runtime.store, json.loads(os.environ["DB_PRINCIPALS"]))
    runtime.stop()
elif config.role == "audit":
    try:
        logging.getLogger("carbon_harbor.ledger").info(
            "ledger_checkpoint %s",
            json.dumps(checkpoint(runtime.store, config.blob_url, runtime.credential)),
        )
    finally:
        runtime.stop()
elif config.role == "api":
    uvicorn.run(
        create_app(config, runtime.store, runtime.documents, runtime=runtime),
        host="0.0.0.0" if config.mode == "azure" else "127.0.0.1",
        port=config.port,
        proxy_headers=False,
        access_log=False,
    )
else:
    runtime.run_worker()
