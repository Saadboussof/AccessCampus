import hashlib
import json
import shutil

import pytest

from pipeline.fixtures import DEMO_DATA, INPUT_FILES, read_demo
from scripts.integrity import matches_sha256


def test_delivered_demo_is_consistent():
    batch = read_demo()
    assert batch.lot_id == "demo-taounate-v2"
    assert len(batch.territories) == 7
    assert len(batch.origins) == 105
    assert len(batch.schools) == 30
    assert sum(school["geometry"] is not None for school in batch.schools) == 28


def test_modified_fixture_is_rejected(tmp_path):
    shutil.copytree(DEMO_DATA, tmp_path, dirs_exist_ok=True)
    path = tmp_path / "schools.geojson"
    records = json.loads(path.read_bytes())
    records["features"][0]["properties"]["name"] = "Altered data"
    path.write_text(json.dumps(records), encoding="utf-8")
    with pytest.raises(ValueError, match="Fixture fingerprint mismatch"):
        read_demo(tmp_path)


def test_text_fixture_fingerprints_work_on_windows_and_linux():
    content = b"school data\r\n"
    digest = hashlib.sha256(content).hexdigest()
    assert matches_sha256(b"school data\n", digest, text=True)
    assert not matches_sha256(b"changed data\n", digest, text=True)
    assert not matches_sha256(b"school data\n", digest)


def test_batch_fingerprint_survives_regeneration_with_unix_newlines(tmp_path):
    shutil.copytree(DEMO_DATA, tmp_path, dirs_exist_ok=True)
    manifest_path = tmp_path / "manifest.json"
    manifest = json.loads(manifest_path.read_bytes())
    for name in INPUT_FILES:
        path = tmp_path / name
        content = path.read_bytes().replace(b"\r\n", b"\n")
        path.write_bytes(content)
        manifest["sha256"][name] = hashlib.sha256(content).hexdigest()
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    assert read_demo(tmp_path).fingerprint == read_demo().fingerprint
