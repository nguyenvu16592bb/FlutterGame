# V2FUN Engine v2027 — v7

Engine đa nền tảng Flutter / Mobile / Web / PC: rig, animation, game 3D,
Mixamo, v2fun, video MoCap. Bản v7, chia module từ file export
`v2fun-engine-v2027.html` (18 MB nguyên khối) để đẩy lên GitHub theo đợt nhỏ.

## Mở thử

Mở `index.html` bằng trình duyệt (khuyến nghị qua HTTP static server hoặc
GitHub Pages; mở `file://` cũng chạy vì model mẫu nhúng sẵn dưới dạng
base64). Cần mạng lần đầu cho Google Fonts; mọi tính năng chính chạy local.

## Có gì trong v7

- **Universal Auto-Rigger — 9 phase** (phase sau chỉ mở khi phase trước đạt):
  1. Import + Pre-check, 2. Phân loại + Tự nhận diện, 3. Căn chỉnh + Đo tỉ lệ,
  4. Marker/Anchor, 5. Fit khung xương template (Mixamo 65 / UE5 / Unity /
  MeshyRig), 6. Skinning + Weight, 7. Sửa rest pose, 8. Kiểm thử + Retarget,
  9. Xuất Mixamo + v2fun + CMU31. Hỗ trợ Humanoid / Quadruped / Bird /
  Creature / Robot / Prop.
- **Tầng trình duyệt ONNX/TFJS (offline):** MediaPipe Pose 33 / Holistic,
  nạp model `.onnx` / `.tfjs` từ file hoặc URL, phân loại động tác,
  làm mượt One Euro + despike, kiểm gót/mũi chân chạm đất, đo FPS/latency/RAM.
  Chạy offline, không tốn tiền, dữ liệu không rời máy.
- Viewport X-ray, 8 clip, timeline 7 track, import/export GLB/FBX,
  MoCap QA, Smart Size Optimizer, thư viện CMU, Flutter 3D Controller.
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
- `assets/boss1-part1..6.js` — model Boss1 mẫu, base64 chia 6 chunk
  (mỗi chunk ≤ 2,9 MB), JS lúc load ghép lại thành GLB rồi nạp như cũ.

## Lưu ý

- Không có packet.ai, Token Factory hay API key nào trong cây này.
- Mọi file đều là text UTF-8, mỗi file ≤ 3,5 MB.
