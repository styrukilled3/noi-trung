import asyncio
import json
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
VOICE = "zh-CN-XiaoxiaoNeural"


async def main():
    sentences = json.loads((ROOT / "data/sentences.json").read_text(encoding="utf-8"))
    manifest_path = ROOT / "audio/manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for s in sentences:
        target = ROOT / "audio" / f"{s['id']}.mp3"
        if target.exists() and manifest.get(s["id"]) == s["zh"]:
            continue
        await edge_tts.Communicate(s["zh"], VOICE).save(str(target))
        manifest[s["id"]] = s["zh"]
        # Ghi sau mỗi file để lỗi giữa chừng không mất phần đã tạo
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        print("ok", s["id"])


asyncio.run(main())
