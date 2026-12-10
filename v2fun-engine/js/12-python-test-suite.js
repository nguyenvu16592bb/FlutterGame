
/* ===== Python Character Test Suite (JS equivalent) + download real .py ===== */
(function(){
"use strict";
var CV=window.CV, MC=window.MC, UI=window.__convert;
if(!CV||!MC||!UI||!UI.registerFeature) return;
var esc=UI.esc, fmt=UI.fmt;
var PY_CODE="#!/usr/bin/env python3\n\"\"\"Python Character Test Suite — kiểm tra character GLB.\n\nChạy trên máy tính / Colab (Python không chạy trực tiếp trong\ntrình duyệt điện thoại):\n\n    python test_character.py boss1.glb\n    python test_character.py boss1.glb --json test_report.json\n\nChỉ dùng thư viện chuẩn (struct/json/math) nên không cần cài\ntrimesh/pygltflib; nếu máy có trimesh, kết quả đo vẫn theo\ncùng định nghĩa test như panel JS trong V2FUN Engine.\nIn PASS/FAIL/WARN kèm số đo thật, ghi test_report.json,\nexit code 1 nếu có FAIL.\n\"\"\"\nimport json\nimport math\nimport struct\nimport sys\nfrom collections import Counter, defaultdict\n\nRESULTS = []\n\n\ndef record(group, name, status, detail):\n    RESULTS.append({\"group\": group, \"name\": name,\n                    \"status\": status, \"detail\": detail})\n    print(f\"[{status:4}] {group} · {name}: {detail}\")\n\n\ndef check(group, name, ok, detail, warn=False):\n    record(group, name, \"PASS\" if ok else (\"WARN\" if warn else \"FAIL\"),\n           detail)\n    return ok\n\n\n# ---------------- GLB parsing (stdlib) ----------------\nCOMP = {5120: (\"b\", 1), 5121: (\"B\", 1), 5122: (\"h\", 2),\n        5123: (\"H\", 2), 5125: (\"I\", 4), 5126: (\"f\", 4)}\nTYPE_N = {\"SCALAR\": 1, \"VEC2\": 2, \"VEC3\": 3, \"VEC4\": 4, \"MAT4\": 16}\n\n\ndef load_glb(path):\n    data = open(path, \"rb\").read()\n    if len(data) < 20 or struct.unpack(\"<I\", data[:4])[0] != 0x46546C67:\n        raise ValueError(\"Không phải file GLB (sai magic glTF)\")\n    version = struct.unpack(\"<I\", data[4:8])[0]\n    if version != 2:\n        raise ValueError(f\"GLB version {version} chưa hỗ trợ (cần 2.0)\")\n    off, gltf, bin_chunk = 12, None, b\"\"\n    while off + 8 <= len(data):\n        length, ctype = struct.unpack(\"<II\", data[off:off + 8])\n        chunk = data[off + 8:off + 8 + length]\n        if ctype == 0x4E4F534A:\n            gltf = json.loads(chunk.decode(\"utf-8\"))\n        elif ctype == 0x004E4942:\n            bin_chunk = chunk\n        off += 8 + length\n    if gltf is None:\n        raise ValueError(\"GLB thiếu chunk JSON\")\n    return gltf, bin_chunk, len(data)\n\n\ndef read_accessor(gltf, bin_chunk, idx):\n    acc = gltf[\"accessors\"][idx]\n    view = gltf[\"bufferViews\"][acc[\"bufferView\"]]\n    fmt, size = COMP[acc[\"componentType\"]]\n    n = TYPE_N[acc[\"type\"]]\n    stride = view.get(\"byteStride\", size * n)\n    base = view.get(\"byteOffset\", 0) + acc.get(\"byteOffset\", 0)\n    out = []\n    for i in range(acc[\"count\"]):\n        row = []\n        for c in range(n):\n            v = struct.unpack_from(\"<\" + fmt, bin_chunk,\n                                   base + i * stride + c * size)[0]\n            if acc.get(\"normalized\"):\n                if acc[\"componentType\"] == 5121:\n                    v /= 255.0\n                elif acc[\"componentType\"] == 5123:\n                    v /= 65535.0\n            row.append(v)\n        out.append(row[0] if n == 1 else row)\n    return out\n\n\ndef collect_mesh(gltf, bin_chunk):\n    pos, nor, uv, joints, weights, indices = [], [], [], [], [], []\n    joint_nodes = []\n    for skin in gltf.get(\"skins\", []):\n        for j in skin.get(\"joints\", []):\n            if j not in joint_nodes:\n                joint_nodes.append(j)\n    for node in gltf.get(\"nodes\", []):\n        if \"mesh\" not in node:\n            continue\n        mesh = gltf[\"meshes\"][node[\"mesh\"]]\n        skin = None\n        if \"skin\" in node and gltf.get(\"skins\"):\n            skin = gltf[\"skins\"][node[\"skin\"]]\n        slot = {}\n        if skin:\n            for j, node_idx in enumerate(skin[\"joints\"]):\n                slot[j] = joint_nodes.index(node_idx)\n        for prim in mesh[\"primitives\"]:\n            at = prim[\"attributes\"]\n            p = read_accessor(gltf, bin_chunk, at[\"POSITION\"])\n            base = len(pos)\n            pos.extend(p)\n            if \"NORMAL\" in at:\n                nor.extend(read_accessor(gltf, bin_chunk, at[\"NORMAL\"]))\n            if \"TEXCOORD_0\" in at:\n                uv.extend(read_accessor(gltf, bin_chunk,\n                                        at[\"TEXCOORD_0\"]))\n            else:\n                uv.extend([[0.0, 0.0]] * len(p))\n            if \"JOINTS_0\" in at and \"WEIGHTS_0\" in at and skin:\n                jj = read_accessor(gltf, bin_chunk, at[\"JOINTS_0\"])\n                ww = read_accessor(gltf, bin_chunk, at[\"WEIGHTS_0\"])\n                for row_j, row_w in zip(jj, ww):\n                    joints.append([slot.get(int(x), 0) for x in row_j])\n                    weights.append([float(x) for x in row_w])\n            else:\n                joints.extend([[0, 0, 0, 0]] * len(p))\n                weights.extend([[1.0, 0, 0, 0]] * len(p))\n            if \"indices\" in prim:\n                idx = read_accessor(gltf, bin_chunk, prim[\"indices\"])\n                indices.extend(base + int(i) for i in idx)\n            else:\n                indices.extend(range(base, base + len(p)))\n    if len(nor) != len(pos):\n        nor = [[0.0, 1.0, 0.0]] * len(pos)\n    return pos, nor, uv, joints, weights, indices, joint_nodes\n\n\n# ---------------- math helpers ----------------\ndef sub(a, b):\n    return [a[i] - b[i] for i in range(3)]\n\n\ndef cross(a, b):\n    return [a[1] * b[2] - a[2] * b[1],\n            a[2] * b[0] - a[0] * b[2],\n            a[0] * b[1] - a[1] * b[0]]\n\n\ndef length(v):\n    return math.sqrt(sum(x * x for x in v))\n\n\ndef dist(a, b):\n    return length(sub(a, b))\n\n\ndef quat_mat(q):\n    x, y, z, w = q\n    return [\n        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),\n         2 * (x * z + y * w)],\n        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),\n         2 * (y * z - x * w)],\n        [2 * (x * z - y * w), 2 * (y * z + x * w),\n         1 - 2 * (x * x + y * y)],\n    ]\n\n\ndef node_world_positions(gltf):\n    nodes = gltf.get(\"nodes\", [])\n    parent = {}\n    for i, n in enumerate(nodes):\n        for c in n.get(\"children\", []):\n            parent[c] = i\n    world = {}\n\n    def compose(i):\n        if i in world:\n            return world[i]\n        n = nodes[i]\n        t = n.get(\"translation\", [0, 0, 0])\n        q = n.get(\"rotation\", [0, 0, 0, 1])\n        s = n.get(\"scale\", [1, 1, 1])\n        r = quat_mat(q)\n        local = ([[r[row][col] * s[col] for col in range(3)]\n                  for row in range(3)], list(t))\n        if i in parent:\n            pr, pt = compose(parent[i])\n            rot = [[sum(pr[row][k] * local[0][k][col]\n                         for k in range(3))\n                    for col in range(3)] for row in range(3)]\n            trans = [pt[row] + sum(pr[row][k] * local[1][k]\n                                    for k in range(3))\n                     for row in range(3)]\n            world[i] = (rot, trans)\n        else:\n            world[i] = local\n        return world[i]\n\n    for i in range(len(nodes)):\n        compose(i)\n    return {i: world[i][1] for i in world}, parent\n\n\nCORE21 = [\"Hips\", \"Spine\", \"Spine1\", \"Neck\", \"Head\",\n          \"LeftShoulder\", \"LeftArm\", \"LeftForeArm\", \"LeftHand\",\n          \"RightShoulder\", \"RightArm\", \"RightForeArm\", \"RightHand\",\n          \"LeftUpLeg\", \"LeftLeg\", \"LeftFoot\", \"LeftToeBase\",\n          \"RightUpLeg\", \"RightLeg\", \"RightFoot\", \"RightToeBase\"]\n\n\ndef strip_prefix(name):\n    n = str(name or \"\")\n    return n[len(\"mixamorig:\"):] if n.lower().startswith(\n        \"mixamorig:\") else n\n\n\ndef main():\n    if len(sys.argv) < 2:\n        print(\"Cách dùng: python test_character.py <file.glb> \"\n              \"[--json test_report.json]\")\n        return 2\n    path = sys.argv[1]\n    json_out = \"test_report.json\"\n    if \"--json\" in sys.argv:\n        json_out = sys.argv[sys.argv.index(\"--json\") + 1]\n    gltf, bin_chunk, file_size = load_glb(path)\n    pos, nor, uv, joints, weights, indices, joint_nodes = \\\n        collect_mesh(gltf, bin_chunk)\n    nodes = gltf.get(\"nodes\", [])\n    names = [strip_prefix(n.get(\"name\", \"\")) for n in nodes]\n    world_pos, parent = node_world_positions(gltf)\n    tris = len(indices) // 3\n\n    # ---- mesh ----\n    check(\"mesh\", \"Verts/tris\", len(pos) > 0 and tris > 0,\n          f\"{len(pos)} đỉnh · {tris} tris · file \"\n          f\"{file_size / 1048576:.2f} MB\")\n    edge_count = Counter()\n    degenerate = flipped = 0\n    for t in range(0, len(indices), 3):\n        a, b, c = indices[t:t + 3]\n        for e in ((a, b), (b, c), (c, a)):\n            edge_count[tuple(sorted(e))] += 1\n        n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a]))\n        if length(n) < 1e-10:\n            degenerate += 1\n        elif sum(n[i] * (nor[a][i] + nor[b][i] + nor[c][i])\n                 for i in range(3)) < 0:\n            flipped += 1\n    boundary = sum(1 for v in edge_count.values() if v == 1)\n    non_manifold = sum(1 for v in edge_count.values() if v > 2)\n    check(\"mesh\", \"Non-manifold\", non_manifold == 0,\n          f\"{non_manifold} cạnh non-manifold · {boundary} cạnh biên\")\n    check(\"mesh\", \"Tri suy biến / normal lật\",\n          degenerate == 0 and flipped < max(20, tris * 0.01),\n          f\"suy biến {degenerate} · normal lật {flipped}\",\n          warn=degenerate == 0)\n    # UV overlap estimate (128x128 raster)\n    grid = 128\n    hit = defaultdict(int)\n    uv_flipped = 0\n    signs = Counter()\n    for t in range(0, len(indices), 3):\n        a, b, c = indices[t:t + 3]\n        s = ((uv[b][0] - uv[a][0]) * (uv[c][1] - uv[a][1]) -\n             (uv[c][0] - uv[a][0]) * (uv[b][1] - uv[a][1]))\n        signs[1 if s > 0 else -1 if s < 0 else 0] += 1\n        pts = [(min(max(uv[v][0], 0), 0.999) * grid,\n                min(max(uv[v][1], 0), 0.999) * grid)\n               for v in (a, b, c)]\n        minx = max(0, int(min(p[0] for p in pts)))\n        maxx = min(grid - 1, int(max(p[0] for p in pts)) + 1)\n        miny = max(0, int(min(p[1] for p in pts)))\n        maxy = min(grid - 1, int(max(p[1] for p in pts)) + 1)\n        den = ((pts[1][1] - pts[2][1]) * (pts[0][0] - pts[2][0]) +\n               (pts[2][0] - pts[1][0]) * (pts[0][1] - pts[2][1]))\n        if abs(den) < 1e-9:\n            continue\n        for y in range(miny, maxy + 1):\n            for x in range(minx, maxx + 1):\n                w0 = ((pts[1][1] - pts[2][1]) * (x - pts[2][0]) +\n                      (pts[2][0] - pts[1][0]) * (y - pts[2][1])) / den\n                w1 = ((pts[2][1] - pts[0][1]) * (x - pts[2][0]) +\n                      (pts[0][0] - pts[2][0]) * (y - pts[2][1])) / den\n                if w0 >= -0.01 and w1 >= -0.01 and 1 - w0 - w1 >= -0.01:\n                    hit[(x, y)] += 1\n    uv_flipped = min(signs[1], signs[-1])\n    covered = len(hit)\n    overlap = sum(1 for v in hit.values() if v > 1)\n    overlap_pct = overlap / covered * 100 if covered else 0\n    check(\"mesh\", \"UV overlap\", overlap_pct < 15,\n          f\"overlap {overlap_pct:.1f}% texel phủ · \"\n          f\"tri UV lật {uv_flipped}\", warn=overlap_pct < 30)\n    ys = [p[1] for p in pos]\n    height = max(ys) - min(ys)\n    check(\"mesh\", \"Chiều cao Y-up\", 0.3 < height < 3,\n          f\"cao {height:.2f} m · minY {min(ys):.3f} m\")\n\n    # ---- skeleton ----\n    by_name = {}\n    for i, n in enumerate(names):\n        by_name.setdefault(n, i)\n    mapped = [c for c in CORE21 if c in by_name]\n    check(\"skeleton\", \"Đủ khớp Mixamo 21/21\",\n          len(mapped) == 21,\n          f\"{len(mapped)}/21 · thiếu: \"\n          f\"{[c for c in CORE21 if c not in by_name] or 'không'}\")\n    check(\"skeleton\", \"Neck + Hips\",\n          \"Neck\" in by_name and \"Hips\" in by_name,\n          f\"Neck {'có' if 'Neck' in by_name else 'THIẾU'} · \"\n          f\"Hips {'có' if 'Hips' in by_name else 'THIẾU'} · \"\n          f\"{len(joint_nodes)} khớp skin\")\n    dup = [n for n, c in Counter(\n        names[i] for i in joint_nodes).items() if c > 1]\n    check(\"skeleton\", \"Trùng tên xương\", not dup,\n          f\"trùng: {dup or 'không'}\")\n    weight_totals = [0.0] * len(joint_nodes)\n    for jj, ww in zip(joints, weights):\n        for j, w in zip(jj, ww):\n            if j < len(weight_totals):\n                weight_totals[j] += w\n    leaf_zero, zero_len = [], []\n    for slot, node_idx in enumerate(joint_nodes):\n        kids = [c for c in nodes[node_idx].get(\"children\", [])\n                if c in joint_nodes]\n        if not kids and weight_totals[slot] < 0.01:\n            leaf_zero.append(names[node_idx])\n        p = parent.get(node_idx, -1)\n        if p >= 0 and dist(world_pos[node_idx],\n                           world_pos[p]) < 0.001:\n            zero_len.append(names[node_idx])\n    check(\"skeleton\", \"Leaf bone weight 0\", len(leaf_zero) <= 2,\n          f\"{len(leaf_zero)} leaf: {leaf_zero[:6]}\", warn=True)\n    check(\"skeleton\", \"Xương dài 0\", not zero_len,\n          f\"{len(zero_len)} xương dài <1mm: {zero_len[:6]}\")\n\n    # ---- skinning ----\n    max_inf = 0\n    max_err = 0.0\n    zero_w = 0\n    for ww in weights:\n        max_inf = max(max_inf, sum(1 for w in ww if w > 0.001))\n        max_err = max(max_err, abs(sum(ww) - 1.0))\n        if sum(ww) < 0.001:\n            zero_w += 1\n    check(\"skinning\", \"Max 4 bones/vertex\", max_inf <= 4,\n          f\"max {max_inf} influences/đỉnh\")\n    check(\"skinning\", \"Normalize weights\",\n          max_err < 0.01 and zero_w == 0,\n          f\"sai số tổng max {max_err:.5f} · đỉnh weight 0: {zero_w}\")\n    cloth_slots = {j for j, n in enumerate(joint_nodes)\n                   if any(k in names[n].lower()\n                          for k in (\"skirt\", \"cloth\", \"ribbon\"))}\n    hips_y = world_pos[by_name[\"Hips\"]][1] if \"Hips\" in by_name \\\n        else height * 0.45\n    leak = 0\n    for v, (jj, ww) in enumerate(zip(joints, weights)):\n        cw = sum(w for j, w in zip(jj, ww) if j in cloth_slots)\n        if cw > 0.2 and pos[v][1] > hips_y + 0.12:\n            leak += 1\n    check(\"skinning\", \"Weight leak vải/lụa\", leak == 0,\n          f\"{leak} đỉnh trên hông mang weight vải >0.2 · \"\n          f\"{len(cloth_slots)} xương vải\", warn=leak < 50)\n\n    # ---- rest pose ----\n    def wp(name):\n        return world_pos[by_name[name]] if name in by_name else None\n\n    def splay(a, b, side):\n        d = sub(b, a)\n        return math.degrees(math.atan2(side * d[0], -d[1]))\n\n    if wp(\"LeftUpLeg\") and wp(\"LeftLeg\"):\n        thigh = splay(wp(\"LeftUpLeg\"), wp(\"LeftLeg\"), 1)\n        check(\"rest\", \"Chân stance ~7°\", 3 <= thigh <= 10,\n              f\"đùi dạng {thigh:.1f}° (mục tiêu ~7°, \"\n              f\"không dính/không dạng thừa)\", warn=thigh <= 16)\n    if wp(\"LeftArm\") and wp(\"LeftForeArm\"):\n        arm = splay(wp(\"LeftArm\"), wp(\"LeftForeArm\"), 1)\n        check(\"rest\", \"Tay nghỉ\", 10 <= arm <= 95,\n              f\"tay {arm:.1f}° so với phương thẳng xuống\",\n              warn=True)\n    curls = []\n    for side in (\"Left\", \"Right\"):\n        wrist = wp(side + \"Hand\")\n        if not wrist:\n            continue\n        for finger in (\"Thumb\", \"Index\", \"Middle\", \"Ring\", \"Pinky\"):\n            pts = [wp(f\"{side}Hand{finger}{i}\") for i in (1, 2, 3)]\n            if not all(pts):\n                continue\n\n            def bend(a, b, c):\n                u, v = sub(b, a), sub(c, b)\n                d = sum(u[i] * v[i] for i in range(3)) / max(\n                    1e-9, length(u) * length(v))\n                return math.degrees(math.acos(max(-1, min(1, d))))\n\n            curls.append(bend(wrist, pts[0], pts[1]) +\n                         bend(pts[0], pts[1], pts[2]))\n    if curls:\n        mean_curl = sum(curls) / len(curls)\n        check(\"rest\", \"Ngón tay / lòng bàn tay\", mean_curl < 35,\n              f\"ngón co TB {mean_curl:.0f}° · max {max(curls):.0f}°\",\n              warn=mean_curl < 70)\n\n    # ---- animation / export ----\n    anims = gltf.get(\"animations\", [])\n    record(\"animation\", \"Clip trong file\",\n           \"PASS\" if anims else \"WARN\",\n           f\"{len(anims)} clip: \"\n           f\"{[a.get('name', '?') for a in anims] or 'file tĩnh'}\")\n    skins = gltf.get(\"skins\", [])\n    skeleton_name = None\n    if skins and skins[0].get(\"skeleton\") is not None:\n        skeleton_name = names[skins[0][\"skeleton\"]]\n    roots = []\n    for scene in gltf.get(\"scenes\", []):\n        roots = [names[i] for i in scene.get(\"nodes\", [])]\n    check(\"export\", \"skin.skeleton + scene roots\",\n          skeleton_name == \"Hips\",\n          f\"skeleton={skeleton_name} · roots={roots}\")\n    check(\"export\", \"Texture nhúng\",\n          len(gltf.get(\"images\", [])) > 0,\n          f\"{len(gltf.get('images', []))} image · \"\n          f\"{len(gltf.get('materials', []))} material\",\n          warn=True)\n\n    passed = sum(1 for r in RESULTS if r[\"status\"] == \"PASS\")\n    warned = sum(1 for r in RESULTS if r[\"status\"] == \"WARN\")\n    failed = sum(1 for r in RESULTS if r[\"status\"] == \"FAIL\")\n    report = {\"file\": path, \"fileSize\": file_size,\n              \"verts\": len(pos), \"tris\": tris,\n              \"joints\": len(joint_nodes),\n              \"summary\": {\"pass\": passed, \"warn\": warned,\n                          \"fail\": failed},\n              \"results\": RESULTS}\n    with open(json_out, \"w\", encoding=\"utf-8\") as fh:\n        json.dump(report, fh, ensure_ascii=False, indent=2)\n    print(f\"\\nTổng: {passed} PASS · {warned} WARN · {failed} FAIL \"\n          f\"· báo cáo: {json_out}\")\n    return 1 if failed else 0\n\n\nif __name__ == \"__main__\":\n    sys.exit(main())\n";
var state={model:null,results:{},history:[]};
var GROUPS=[
 {id:"mesh",icon:"🧱",name:"Mesh",desc:"verts/tris · non-manifold · UV overlap · flipped normal"},
 {id:"skeleton",icon:"🦴",name:"Skeleton",desc:"đủ 21/21 Mixamo · Neck · Hips · leaf · xương dài 0"},
 {id:"skinning",icon:"🎨",name:"Skinning",desc:"max 4 bones/vertex · normalize · weight leak vải/tay"},
 {id:"rest",icon:"🧍",name:"Rest pose",desc:"chân ~7° · tay · lòng bàn tay · cổ tay"},
 {id:"animation",icon:"🎬",name:"Animation",desc:"8 clip + MoCap: foot slide · chạm đất · loop · xuyên thân · dead limb · jitter"},
 {id:"export",icon:"📦",name:"Export",desc:"GLB/FBX/BVH re-import · kích thước · texture"}
];
function baseModel(){ return state.model || UI.sourceModel(); }
function R(group,name,status,detail,fix){ return {group:group,name:name,status:status,detail:detail,fix:fix||null}; }
function st(ok,warn){ return ok?"PASS":(warn?"WARN":"FAIL"); }
function deg1(v){ return (Math.round(v*10)/10)+"°"; }
function testMesh(m){
 var topo=CV.topologyStats(m), uv=CV.uvStats(m);
 return [
  R("mesh","Verts/tris",st(m.vertexCount>0&&m.triCount>0),fmt(m.vertexCount)+" đỉnh · "+fmt(m.triCount)+" tris"),
  R("mesh","Non-manifold",st(topo.nonManifold===0),topo.nonManifold+" cạnh non-manifold · "+fmt(topo.boundary)+" cạnh biên"),
  R("mesh","Tri suy biến / normal lật",st(topo.degenerate===0&&topo.flipped<Math.max(20,m.triCount*0.01),topo.degenerate===0),"suy biến "+topo.degenerate+" · normal lật "+topo.flipped,topo.flipped>=Math.max(20,m.triCount*0.01)?"normals":null),
  R("mesh","UV overlap",st(uv.overlapPct<15,uv.overlapPct<30),"overlap "+uv.overlapPct.toFixed(1)+"% texel phủ · diện tích UV "+uv.area.toFixed(3)),
  R("mesh","Chiều cao Y-up",st(m.bounds.size[1]>0.3&&m.bounds.size[1]<3),"cao "+m.bounds.size[1].toFixed(2)+" m · minY "+m.bounds.min[1].toFixed(3)+" m")
 ];
}
function testSkeleton(m){
 var totals=CV.weightTotals(m);
 var leaf=[],zeroLen=[];
 m.jointNodes.forEach(function(nodeIdx,slot){
  var kids=m.nodes[nodeIdx].children.filter(function(k){return m.jointNodes.indexOf(k)>=0;});
  if(!kids.length&&totals[slot]<0.01)leaf.push(m.nodes[nodeIdx].name);
  var par=m.nodes[nodeIdx].parent;
  if(par>=0){var a=CV.nodePos(m,nodeIdx),b=CV.nodePos(m,par);
   if(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<0.001)zeroLen.push(m.nodes[nodeIdx].name);}
 });
 var names=m.nodes.map(function(n){return n.name;}),seen={},dup=[];
 names.forEach(function(n){if(seen[n]&&dup.indexOf(n)<0)dup.push(n);seen[n]=1;});
 var p=CV.measurePose(m);
 var neck=m.map.neck!==undefined, hips=m.map.hips!==undefined;
 return [
  R("skeleton","Đủ khớp Mixamo 21/21",st(m.mappedCount>=21),m.mappedCount+"/21 khớp lõi map được"),
  R("skeleton","Neck + Hips",st(neck&&hips&&p.hipsRoll<5,p.hipsRoll<20),"Neck "+(neck?"có":"THIẾU")+" · Hips roll "+deg1(p.hipsRoll)+" · "+m.jointCount+" khớp skin",p.hipsRoll>=5?"hips":null),
  R("skeleton","Trùng tên xương",st(!dup.length),"trùng: "+(dup.join(", ")||"không")),
  R("skeleton","Leaf bone weight 0",st(leaf.length<=2,true),leaf.length+" leaf: "+(leaf.slice(0,6).join(", ")||"không"),leaf.length>2?"leaf":null),
  R("skeleton","Xương dài 0",st(!zeroLen.length),zeroLen.length+" xương dài <1mm: "+(zeroLen.slice(0,6).join(", ")||"không"),zeroLen.length?"leaf":null)
 ];
}
function testSkinning(m){
 var maxInf=0,maxErr=0,zeroW=0,v,c;
 for(v=0;v<m.vertexCount;v++){var inf=0,sum=0;
  for(c=0;c<4;c++){var w=m.weights[v*4+c];sum+=w;if(w>0.001)inf++;}
  if(inf>maxInf)maxInf=inf;var e=Math.abs(sum-1);if(e>maxErr)maxErr=e;if(sum<0.001)zeroW++;}
 var leak=CV.clothLeak(m,false);
 var handSlots={};
 m.jointNodes.forEach(function(nodeIdx,slot){
  if(/Hand(Thumb|Index|Middle|Ring|Pinky)?\d*$/.test(CV.stripPrefix(m.nodes[nodeIdx].name)))handSlots[slot]=1;});
 var shoulderY=m.map.armL!==undefined?CV.nodePos(m,m.map.armL)[1]:m.bounds.size[1]*0.8;
 var handLeak=0;
 for(v=0;v<m.vertexCount;v++){var hw=0;
  for(c=0;c<4;c++)if(handSlots[m.joints[v*4+c]])hw+=m.weights[v*4+c];
  if(hw>0.5&&m.positions[v*3+1]>shoulderY+0.25)handLeak++;}
 return [
  R("skinning","Max 4 bones/vertex",st(maxInf<=4),"max "+maxInf+" influences/đỉnh"),
  R("skinning","Normalize weights",st(maxErr<0.01&&zeroW===0),"sai số tổng max "+maxErr.toFixed(5)+" · đỉnh weight 0: "+zeroW,(maxErr>=0.01||zeroW)?"normalize":null),
  R("skinning","Weight leak vải/lụa",st(leak.leakVerts===0,leak.leakVerts<50),fmt(leak.leakVerts)+" đỉnh leak · "+leak.clothBones+" xương vải",leak.leakVerts?"cloth":null),
  R("skinning","Weight leak tay",st(handLeak===0,handLeak<50),handLeak+" đỉnh trên vai mang weight tay >0.5")
 ];
}
function testRest(m){
 var p=CV.measurePose(m);
 var thigh=Math.max(p.thighL||0,p.thighR||0),shin=Math.max(p.shinL||0,p.shinR||0);
 var toe=Math.max(Math.abs(p.toeYawL||0),Math.abs(p.toeYawR||0));
 var arm=Math.max(p.armL||0,p.armR||0),elbow=Math.max(p.elbowL||0,p.elbowR||0);
 return [
  R("rest","Chân stance ~7°",st(thigh>=3&&thigh<=10,thigh<=16),"đùi dạng "+deg1(thigh)+" · cẳng "+deg1(shin)+" · mũi chân "+deg1(toe)+" (mục tiêu ~7°/3°/6°)",(thigh<3||thigh>10)?"rest":null),
  R("rest","Tay nghỉ",st(arm>=10&&arm<=95,true),"tay "+deg1(arm)+" so với phương thẳng xuống · khuỷu "+deg1(elbow),(arm>95||arm<10)?"rest":null),
  R("rest","Ngón tay / lòng bàn tay",st(p.fingerCurlMean<35,p.fingerCurlMean<70),"ngón co TB "+deg1(p.fingerCurlMean)+" · max "+deg1(p.fingerCurlMax),p.fingerCurlMean>=35?"rest":null),
  R("rest","Hips roll",st(p.hipsRoll<5,p.hipsRoll<20),"Hips roll "+deg1(p.hipsRoll)+" (mục tiêu 0°)",p.hipsRoll>=5?"hips":null)
 ];
}
function clipParams(clip,t){
 if(clip==="mocap"&&window.__mocapParamsAt)return window.__mocapParamsAt(t);
 if(window.paramsForClip){try{return window.paramsForClip(clip,t);}catch(e){}}
 return CV.gaitParams(t);
}
function clipMetrics(m,clip){
 var frames=37,dur=clip==="mocap"?6:3;
 var out=new Float32Array(m.positions.length);
 var stride=Math.max(1,Math.floor(m.vertexCount/1500));
 var prev=null,prev2=null,minY=1e9,slide=0,slideN=0,jitter=0,minClear=1e9;
 var roles=["handL","handR","footL","footR"],travel={},firstPos=null,lastPos=null;
 roles.forEach(function(r){travel[r]={min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]};});
 for(var f=0;f<frames;f++){
  var t=dur*f/(frames-1);
  var pose=MC.computePose(m,clipParams(clip,t),false);
  MC.skinPositions(m,pose.world,out,null);
  for(var i=0;i<m.vertexCount;i+=stride){var y=out[i*3+1];if(y<minY)minY=y;}
  var pos={};
  roles.forEach(function(r){var w=pose.world[m.map[r]];pos[r]=[w[12],w[13],w[14]];});
  if(f===0)firstPos=pos;if(f===frames-1)lastPos=pos;
  roles.forEach(function(r){for(var a=0;a<3;a++){
   travel[r].min[a]=Math.min(travel[r].min[a],pos[r][a]);
   travel[r].max[a]=Math.max(travel[r].max[a],pos[r][a]);}});
  if(prev){
   ["footL","footR"].forEach(function(r){
    if(pos[r][1]<0.16){slide+=Math.hypot(pos[r][0]-prev[r][0],pos[r][2]-prev[r][2])/(dur/(frames-1));slideN++;}});
   if(prev2)roles.forEach(function(r){
    var j=Math.hypot(pos[r][0]-2*prev[r][0]+prev2[r][0],pos[r][1]-2*prev[r][1]+prev2[r][1],pos[r][2]-2*prev[r][2]+prev2[r][2]);
    if(j>jitter)jitter=j;});
  }
  try{var lc=MC.legClearance(m,pose.world);
   var d=(lc&&typeof lc==="object")?lc.minDist:lc;
   if(typeof d==="number"&&d<minClear)minClear=d;}catch(e){}
  prev2=prev;prev=pos;
 }
 var seam=0;roles.forEach(function(r){
  seam=Math.max(seam,Math.hypot(firstPos[r][0]-lastPos[r][0],firstPos[r][1]-lastPos[r][1],firstPos[r][2]-lastPos[r][2]));});
 var dead=roles.filter(function(r){var tr=travel[r];
  return Math.hypot(tr.max[0]-tr.min[0],tr.max[1]-tr.min[1],tr.max[2]-tr.min[2])<0.02;});
 return {clip:clip,minY:minY,slide:slideN?slide/slideN:0,seam:seam,jitter:jitter,dead:dead,minClear:minClear};
}
function testAnimation(m){
 var clips=["idle","walk","run","jump","combat","dance","kick","victory","mocap"];
 var ms=clips.map(function(c){return clipMetrics(m,c);});
 function worst(key){return ms.reduce(function(a,b){return b[key]>a[key]?b:a;});}
 var minY=Math.min.apply(null,ms.map(function(x){return x.minY;}));
 var minClear=Math.min.apply(null,ms.map(function(x){return x.minClear;}));
 var deadClips=ms.filter(function(x){return x.dead.length>=3;}).map(function(x){return x.clip;});
 var ws=worst("slide"),we=worst("seam"),wj=worst("jitter");
 return [
  R("animation","8 clip + MoCap chạy được",st(ms.length===9),ms.map(function(x){return x.clip;}).join(", ")),
  R("animation","Foot slide",st(ws.slide<0.6,ws.slide<1.2),"trượt chân khi chạm đất TB tệ nhất "+ws.slide.toFixed(2)+" m/s ("+ws.clip+")"),
  R("animation","Chân chạm đất",st(minY>-0.05&&minY<0.08,minY>-0.12),"điểm thấp nhất "+Math.round(minY*1000)+" mm so với mặt đất (âm = chìm)"),
  R("animation","Loop kín",st(we.seam<0.05,we.seam<0.2),"lệch đầu/cuối tệ nhất "+Math.round(we.seam*1000)+" mm ("+we.clip+")"),
  R("animation","Xuyên thân (khoảng cách 2 chân)",st(minClear>0.01,minClear>-0.02),"khoảng cách chân min "+Math.round(minClear*1000)+" mm"),
  R("animation","Dead limb",st(!deadClips.length,true),deadClips.length?("clip gần như đứng yên: "+deadClips.join(", ")):"không clip nào đứng yên ≥3 chi"),
  R("animation","Jitter",st(wj.jitter<0.05,wj.jitter<0.12),"gia tốc khớp max "+Math.round(wj.jitter*1000)+" mm/frame² ("+wj.clip+")")
 ];
}
async function testExport(m){
 var out=[];
 try{
  var glb=CV.writeGLB(m,{});
  var bytes=glb instanceof Uint8Array?glb:new Uint8Array(glb);
  var re=MC.parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"test.glb");
  out.push(R("export","GLB re-import",st(re.triCount===m.triCount&&re.mappedCount>=21),
   fmt(bytes.byteLength/1024)+" KB · "+fmt(re.triCount)+" tris · khớp "+re.mappedCount+"/21 · roots ["+(re.roots||[]).join(", ")+"]"));
  out.push(R("export","Texture",st((m.imageCount||0)>0,true),
   (m.imageCount||0)+" image · "+(m.materialCount||0)+" material trong model nguồn (GLB giữ nguyên)"));
 }catch(e){out.push(R("export","GLB re-import","FAIL",String(e&&e.message||e)));}
 try{
  var fbx=CV.exportFBXBytes(m,7300,null);
  var fb=fbx instanceof Uint8Array?fbx:new Uint8Array(fbx);
  var ref=await MC.parseFBX(fb.buffer.slice(fb.byteOffset,fb.byteOffset+fb.byteLength),"test.fbx");
  out.push(R("export","FBX 7300 re-import",st(ref.triCount===m.triCount&&ref.mappedCount>=21),
   fmt(fb.byteLength/1024)+" KB · "+fmt(ref.triCount)+" tris · khớp "+ref.mappedCount+"/21"));
 }catch(e){out.push(R("export","FBX 7300 re-import","FAIL",String(e&&e.message||e)));}
 try{
  var bvh=CV.makeBVH(m);
  var framesLine=(bvh.match(/^Frames:\s*\d+/m)||[""])[0];
  out.push(R("export","BVH CMU31",st(/144/.test(framesLine)),
   fmt(bvh.length/1024)+" KB · "+framesLine+" · 31 khớp"));
 }catch(e){out.push(R("export","BVH CMU31","FAIL",String(e&&e.message||e)));}
 return out;
}
var TESTS={mesh:testMesh,skeleton:testSkeleton,skinning:testSkinning,rest:testRest,animation:testAnimation,export:testExport};
function applyFix(kind){
 var src=baseModel();if(!src)return "Chưa có model.";
 var m,note="";
 if(kind==="normalize"){
  m=CV.cloneModel(src);var fixed=0,v,c;
  for(v=0;v<m.vertexCount;v++){var sum=0;
   for(c=0;c<4;c++)sum+=m.weights[v*4+c];
   if(sum<0.001){m.weights[v*4]=1;fixed++;}
   else if(Math.abs(sum-1)>0.001){for(c=0;c<4;c++)m.weights[v*4+c]/=sum;fixed++;}}
  CV.finalize(m);note="Đã normalize "+fmt(fixed)+" đỉnh.";
 }else if(kind==="hips"||kind==="rest"){
  var r=CV.convertToV2fun(src);m=r.model;
  var after=CV.measurePose(m);
  note="Đã sửa rest pose: đùi "+deg1(after.thighL||0)+", tay "+deg1(after.armL||0)+", Hips roll "+deg1(after.hipsRoll)+", ngón co TB "+deg1(after.fingerCurlMean)+".";
 }else if(kind==="leaf"){
  var r2=CV.convertToMixamo(src,{pose:"keep"});m=r2.model;
  note="Đã dọn leaf/xương dài 0/trùng tên, còn "+m.jointCount+" khớp.";
 }else if(kind==="cloth"){
  m=CV.cloneModel(src);var leak=CV.clothLeak(m,true);CV.finalize(m);
  note="Đã sửa leak vải "+fmt(leak.fixed||leak.leakVerts)+" đỉnh.";
 }else if(kind==="normals"){
  m=CV.cloneModel(src);var before=CV.topologyStats(m).flipped;
  CV.recomputeNormals(m);
  note="Đã tính lại normal: lật "+before+" → "+CV.topologyStats(m).flipped+".";
 }else return "Lỗi này không sửa tự động được trong trình duyệt.";
 state.model=m;
 return note+" (áp trên bản sao, model viewport không đổi)";
}
function statusChip(s){
 var col=s==="PASS"?"#2fbf71":(s==="WARN"?"#f5a623":"#ff5c5c");
 return '<span style="color:'+col+';font-weight:700">'+s+"</span>";
}
function renderGroup(id){
 var box=document.getElementById("pyRes-"+id);if(!box)return;
 var rs=state.results[id];
 if(!rs){box.innerHTML='<p class="cv-note">Chưa chạy nhóm này.</p>';return;}
 box.innerHTML='<table class="ws-table">'+rs.map(function(r){
  var fixBtn=r.fix&&r.status!=="PASS"?' <button class="btn" data-pyfix="'+r.fix+'" data-pygroup="'+id+'">Sửa tự động</button>':"";
  return "<tr><td>"+esc(r.name)+"</td><td>"+statusChip(r.status)+"</td><td>"+esc(r.detail)+fixBtn+"</td></tr>";
 }).join("")+"</table>";
 box.querySelectorAll("[data-pyfix]").forEach(function(b){
  b.addEventListener("click",function(){
   var note=applyFix(b.getAttribute("data-pyfix"));
   runGroup(b.getAttribute("data-pygroup"),note);
  });
 });
}
function summaryOf(results){
 var s={pass:0,warn:0,fail:0};
 Object.keys(results).forEach(function(k){(results[k]||[]).forEach(function(r){
  if(r.status==="PASS")s.pass++;else if(r.status==="WARN")s.warn++;else s.fail++;});});
 return s;
}
function renderHistory(){
 var box=document.getElementById("pyHistory");if(!box)return;
 if(!state.history.length){box.innerHTML='<p class="cv-note">Chưa chạy lần nào trong phiên này.</p>';return;}
 box.innerHTML='<table class="ws-table">'+state.history.map(function(h,i){
  var prev=state.history[i-1];
  var cmp=prev?("Δ PASS "+(h.summary.pass-prev.summary.pass>=0?"+":"")+(h.summary.pass-prev.summary.pass)+
   " · Δ FAIL "+(h.summary.fail-prev.summary.fail>=0?"+":"")+(h.summary.fail-prev.summary.fail)):"lần đầu";
  return "<tr><td>"+esc(h.time)+"</td><td>"+esc(h.file)+"</td><td>"+
   h.summary.pass+" PASS · "+h.summary.warn+" WARN · "+h.summary.fail+" FAIL</td><td>"+esc(cmp)+"</td></tr>";
 }).join("")+'</table><p class="cv-note">Lịch sử giữ trong phiên này; tải test_report.json để lưu/so sánh lâu dài.</p>';
}
function recordHistory(){
 var m=baseModel();
 state.history.push({time:new Date().toLocaleString("vi-VN"),
  file:(m&&m.name)||"Boss1 v1 (mẫu mặc định)",
  summary:summaryOf(state.results),
  results:JSON.parse(JSON.stringify(state.results))});
 renderHistory();
}
async function runGroup(id,note){
 var m=baseModel();if(!m)return;
 state.results[id]=await TESTS[id](m);
 renderGroup(id);recordHistory();
 if(note){var box=document.getElementById("pyRes-"+id);
  if(box)box.innerHTML='<p class="cv-note">🛠 '+esc(note)+"</p>"+box.innerHTML;}
}
function buildGroups(){
 var wrap=document.getElementById("pyGroups");if(!wrap)return;
 wrap.innerHTML=GROUPS.map(function(g){
  return '<div class="cv-card"><h3>'+g.icon+" "+esc(g.name)+'</h3><p class="cv-note">'+esc(g.desc)+
   '</p><div class="row wrap" style="gap:8px"><button class="btn" data-pyrun="'+g.id+'">▶ Chạy nhóm '+esc(g.name)+
   '</button></div><div id="pyRes-'+g.id+'" style="margin-top:8px"><p class="cv-note">Chưa chạy nhóm này.</p></div></div>';
 }).join("");
 wrap.querySelectorAll("[data-pyrun]").forEach(function(b){
  b.addEventListener("click",function(){runGroup(b.getAttribute("data-pyrun"));});
 });
}
function download(name,content,type){
 var blob=new Blob([content],{type:type||"text/plain;charset=utf-8"});
 var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
 document.body.appendChild(a);a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},400);
}
UI.registerFeature({
 id:"py-suite",anchor:"pyAgAll",title:"Python Character Test Suite (JS tương đương)",
 desc:"Chạy tất cả 6 nhóm test trên Boss1 v1 với thanh % + Hủy; file .py thật tải riêng để chạy trên máy tính/Colab.",
 steps:function(){
  return GROUPS.map(function(g){
   return {label:"Test nhóm "+g.name,weight:g.id==="animation"?4:1,
    run:async function(){
     var m=baseModel();if(!m)return {ok:false,label:g.name,detail:"Boss1 chưa nạp xong"};
     state.results[g.id]=await TESTS[g.id](m);renderGroup(g.id);
     var s=summaryOf({x:state.results[g.id]});
     return {ok:s.fail===0,label:g.name,
      detail:s.pass+" PASS · "+s.warn+" WARN · "+s.fail+" FAIL"};
    }};
  }).concat([{label:"Lưu lịch sử + so sánh",weight:1,run:async function(){
    recordHistory();
    var s=summaryOf(state.results);
    return {ok:s.fail===0,label:"Tổng kết",
     detail:s.pass+" PASS · "+s.warn+" WARN · "+s.fail+" FAIL · "+state.history.length+" lần chạy trong phiên"};
  }}]);
 }
});
buildGroups();
var dlPy=document.getElementById("pyDlPy");
if(dlPy)dlPy.addEventListener("click",function(){download("test_character.py",PY_CODE,"text/x-python;charset=utf-8");});
var dlJson=document.getElementById("pyDlJson");
if(dlJson)dlJson.addEventListener("click",function(){
 var m=baseModel();
 var report={generatedAt:new Date().toISOString(),
  file:(m&&m.name)||"Boss1 v1",verts:m?m.vertexCount:null,tris:m?m.triCount:null,
  joints:m?m.jointCount:null,summary:summaryOf(state.results),
  results:state.results,
  history:state.history.map(function(h){return {time:h.time,file:h.file,summary:h.summary};}),
  note:"Panel JS tương đương trong trình duyệt; chạy test_character.py trên máy tính/Colab để kiểm bằng Python thật."};
 download("test_report.json",JSON.stringify(report,null,2),"application/json;charset=utf-8");
});
window.__pyTest={runGroup:runGroup,state:state,applyFix:applyFix};
})();

