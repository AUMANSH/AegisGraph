"""Provision a Fabric lakehouse or bind the model to its SQL endpoint."""

import argparse
import base64
import json
import os
import urllib.request
from pathlib import Path
from uuid import UUID

ROOT = Path(__file__).parent


def publish(workspace, endpoint=None):
    if endpoint:
        if (
            not endpoint.endswith(".datawarehouse.fabric.microsoft.com")
            or not endpoint.split(".")[0].isalnum()
            or endpoint.count(".") != 4
        ):
            raise ValueError("unexpected endpoint")
        parts = []
        for file in sorted((ROOT / "model").rglob("*")):
            if file.is_file():
                content = file.read_text().replace("$ENDPOINT", endpoint)
                parts.append(
                    {
                        "path": file.relative_to(ROOT / "model").as_posix(),
                        "payload": base64.b64encode(content.encode()).decode(),
                        "payloadType": "InlineBase64",
                    }
                )
        body = {"displayName": "Aegis Risk", "definition": {"parts": parts}}
        resource = "semanticModels"
    else:
        resource = "lakehouses"
        body = json.loads((ROOT / "lakehouse.json").read_text())
    url = f"https://api.fabric.microsoft.com/v1/workspaces/{UUID(workspace)}/{resource}"
    request = urllib.request.Request(
        url,
        json.dumps(body).encode(),
        {
            "Authorization": "Bearer " + os.environ["FABRIC_TOKEN"],
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        print(response.status, response.headers.get("Location"), response.read().decode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("workspace")
    parser.add_argument("--endpoint")
    publish(**vars(parser.parse_args()))
