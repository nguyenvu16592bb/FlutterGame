# V2FUN Engine v2027 — v14

Engine đa nền tảng Flutter / Mobile / Web / PC: rig, animation, game 3D,
Mixamo, v2fun, video MoCap. Bản v14, chia module từ file export
`v2fun-engine-v2027.html` (36,0 MB nguyên khối — base64 Boss1 bị lặp 2 lần
trong export nên đã dedupe về 1 bản, giống v11/v12) để đẩy lên GitHub theo đợt nhỏ.
Tiêu đề đầu trang: "AI Motion Capture & Video → 3D MoCap".

## Mở thử

Mở `index.html` bằng trình duyệt (khuyến nghị qua HTTP static server hoặc
GitHub Pages; mở `file://` cũng chạy vì model mẫu nhúng sẵn dưới dạng
base64). Cần mạng lần đầu cho Google Fonts; mọi tính năng chính chạy local.

## Có gì mới từ v8 đến v11 (so với v7)

- **v8 — MaxBake-style workspace 14 tab:** Bake Lab (Normal/AO/Curvature/
  Position/Thickness/ID/PBR, cage, Leak Fixer, Preview, UDIM, batch),
  Texture/Material node Standard Surface, Sculpt/Retopology/UV/Cloth,
  Face/Finger Rig, rig hiện đại modular/IK-FK/retarget, Game Mode, Render Lab.
- **v9 — Flutter Scene + Flutter hiện đại (KHÔNG viết game vào):**
  panel Flutter Scene (bdero/flutter_scene: scene graph, PBR, skeletal
  animation, physics kiểu Rapier, audio kiểu SoLoud, .fscene JSON, scene
  editor, xuất code Dart), Flutter GPU/Impeller, flutter_3d_controller
  v2.3.0, Dart 3/Material 3/Riverpod/BLoC, xuất project đa nền tảng,
  Performance Lab.
- **v10 — AutoRig v1.0.3 theo video MaxBake của Đoàn Tuấn Anh:**
  AutoRig 2 nhân vật liên tiếp, body segmentation tô màu từng bộ phận,
  hộp thoại tiến trình 'Auto Rig: character in parts', Face Rig 66 điểm
  control, Skin Weights Lab (brush, heatmap, kiểm leak, normalize).
- **v11 — Sửa lỗi mobile tự cuộn:** mở trang trên mobile không còn bị kéo
  xuống dưới (bảng góc MoCap QA chỉ cuộn trong hộp của nó).
- **v12 — Retopology + Meshy→Mixamo→v2fun + Auto Gen AI + Python Test Suite
  + Rig thế hệ mới:** Retopology (decimate 50/25/10%, quad remesh, kiểm
  topology/Hausdorff, xuất GLB/FBX giảm), pipeline 2 chiều Meshy → Mixamo
  (mixamorig:*, Neck tổng hợp, Hips 0°, kiểm 17/17·19/19·21/21) → v2fun
  (Hips root, sửa rest pose chân ~7°, sửa leak vải, BVH CMU31 144f), nút
  Auto Gen AI (loading % + Hủy) cho mọi tính năng lớn + panel phân tích
  nhược điểm, Python Character Test Suite (tải test_character.py thật),
  rig muscle/soft-body/spring, advanced IK, procedural Fish/Snake/Spider/
  Insect, retarget Mixamo↔UE5↔Unity↔MeshyRig↔v2fun, Rig QA điểm 0–100.
- **v13 — MoCap thế hệ mới + sửa import Meshy + sửa Boss1 chạy ngược +
  cân lại 3 cột:** multi-camera 2 góc (đồng bộ/triangulation), foot-lock,
  floor contact, foot slide 54,9 → 0,2 cm/s (chuẩn CMU 2 cm/s), Animation
  Lab (motion matching, warp, loop auto-close), thư viện CMU mở rộng;
  sửa parser FBX (thứ tự Euler + TransformLink) để import được Boss2,
  soi_boss quadruped, Lệnh Hồ Sung GLB/FBX 7400; đảo pha gối sửa Boss1
  chạy ngược; Import/Export lên cột 1 sau viewport, CMU cột 3,
  Auto-Rigger 9 Phase dưới cùng cột 3, MoCap QA + Rig Lab dưới cùng cột 1.
- **v14 — Video → Nhân vật CMU MoCap + vá tay T-pose + Auto Gen AI trích
  video thật + export nhân vật import + Preset 39 clip:** panel Video →
  Nhân vật CMU MoCap (CMU Mannequin mặc định, Boss1 Object B, skeleton
  overlay tắt mặc định); vá tay armAlign đo bind từng model (hết tay
  T-pose đứng yên); Auto Gen AI trích motion thật từ video đã upload
  (poseWorldLandmarks, rootYaw xoay 360°), chưa có video báo rõ mẫu demo;
  thứ tự panel Preset Animations → Import/Export → AI Motion Capture;
  mọi đường export xuất đúng nhân vật đã import (kèm nút kiểm thử export);
  thư viện Preset 39 clip (thêm 27 clip Punch/Kick/Combo/Attack procedural).
- Giữ nguyên v7: Universal Auto-Rigger 9 phase, tầng trình duyệt ONNX/TFJS
  offline, viewport X-ray, 8 clip, timeline 7 track, import/export
  GLB/FBX, MoCap QA, Smart Size Optimizer, thư viện CMU.
- Nhân vật mẫu mặc định: Boss1 v1 (`Boss1_naraka_v2fun_fixed.glb`,
  13.045.104 B, 58 khớp, 3 texture, Mixamo map 21/21).

## Cấu trúc

- `index.html` — trang chính (nhẹ, tham chiếu các module dưới đây)
- `css/style.css` — toàn bộ style
- `js/00-model-core.js` — GLB/glTF + FBX import/export, skinning, retarget
- `js/01-app-core.js` — app core / UI chung
- `js/02-model-ui.js` — viewport WebGL, import-export, Boss1 test suite
- `js/03-rig-animation-lab.js` — Rig & Animation Lab, MoCap QA, Optimizer
- `js/04-cmu-flutter-hq.js` — CMU Library, Flutter 3D Controller, HQ MoCap
- `js/05-weakness-analysis.js` — phân tích nhược điểm nhân vật
- `js/06-github-mocap-pipeline.js` — pipeline MoCap GitHub, preset Mixamo/v2fun
- `js/07-auto-rigger.js` — Universal Auto-Rigger 9 phase
- `js/08-onnx-tfjs.js` — tầng trình duyệt ONNX/TFJS
- `js/09-workspace-labs.js` — Workspace Labs (Bake/Texture/Sculpt/Retopo/
  UV/Cloth/Face/Render) + Flutter Scene + AutoRig v1.0.3
- `js/10-retopo-convert-core.js` — Retopology + Meshy/Mixamo/v2fun convert core
- `js/11-convert-ui-autogen.js` — Convert UI + Auto Gen AI framework
- `js/12-python-test-suite.js` — Python Character Test Suite (bản JS + tải .py thật)
- `js/13-rig-nextgen.js` — Rig thế hệ mới (muscle/IK/procedural/retarget/QA)
- `js/14-mocap-gen2.js` — Animation MoCap thế hệ mới (multi-camera, foot-lock,
  Animation Lab, thư viện motion mở rộng, manifest HQ JSON)
- `js/15-cmu-video.js` — Video → Nhân vật CMU MoCap
- `assets/boss1-part1..6.js` — model Boss1 mẫu, base64 chia 6 chunk
  (mỗi chunk ≤ 2,9 MB), JS lúc load ghép lại thành GLB rồi nạp như cũ.
  Link "Tải assets/boss1.glb" trong panel Flutter được JS gán lại từ
  các chunk này lúc load (không còn base64 lặp trong index.html).

## Lưu ý

- Không có packet.ai, Token Factory hay API key nào trong cây này.
- Mọi file đều là text UTF-8, mỗi file ≤ 3,5 MB.
