#!/bin/bash
# ทำตัวขยับ + ภาพผิว ทีละตัว: PORT=4660 bash all.sh soft jean ...   → public/flow-people/<ตัว>-<work|sew>.glb (ไฟล์ดิบลบทิ้งให้)
cd "$(dirname "$0")"; BL="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
# อบทีละท่าในหน้าใหม่เสมอ (อบ 2 ท่าต่อกันในหน้าเดียว = ท่าที่สองอ่านตำแหน่งเพี้ยน)
for k in "$@"; do node run.mjs bake $k work | cut -c1-60; node run.mjs bake $k sew | cut -c1-60
 for c in work sew; do ( "$BL" -b --python dectex.py -- out/$k-$c out/$k-$c-t.json ${TRI:-9000} 1024 2.2 ${WELD:-5000} 2>&1 | grep -E "ISLANDS|cover|DONE|PART|Error" | tr '\n' ' '; node glbtex.cjs out/$k-$c-t.json ../../public/flow-people/$k-$c.glb 85 512 ) & done; wait
 rm -f out/$k-*.tex out/$k-*.bin out/$k-*-t.json out/$k-*-t.json.rgb
done
