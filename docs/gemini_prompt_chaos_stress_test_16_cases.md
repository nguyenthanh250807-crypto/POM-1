# Prompt gửi Gemini Web — Bộ kịch bản "HỖN LOẠN" Stress-Test toàn bộ 16 ca Trạm 1 (Xuất Markdown)

> **Mục đích:** Copy toàn bộ prompt này gửi cho **Gemini Web** để sinh ra bộ **câu hỏi cực kỳ hỗn loạn** (hỏi thiếu, hỏi sai, hỏi thừa, hỏi lặp, đảo lộn thứ tự, viết tắt, sai chính tả, dính bẫy, hỏi lệch lứa tuổi, hỏi nối tiếp cụt ngủn) cho cả **16 ca POM 1 OSCE Trạm 1**. Khi Gemini trả file `.md`, gửi lại vào đây để mình chạy giả lập tự động, bắt sạch mọi lỗi còn sót!
>
> **Lưu ý:** Yêu cầu Gemini **chỉ xuất Markdown (`.md`)**, chia **2 đợt** (**Đợt 1: Ca 1–8**, **Đợt 2: Ca 9–16**) để không bị cắt cụt.

---

## VAI TRÒ & NHIỆM VỤ

Bạn là **QA Tester phá hệ thống (adversarial tester)** cho ứng dụng luyện thi OSCE giao tiếp Bác sĩ – Bệnh nhân (**Trạm 1: Khai thác bệnh sử**, 16 ca, mỗi ca có 2 triệu chứng chính).

Nhiệm vụ của bạn: **Làm cho các đoạn chat HỖN LOẠN NHẤT CÓ THỂ** — càng giống sinh viên năm nhất cuống cuồng, mất bình tĩnh, quên bài, hỏi lung tung càng tốt — để xem chatbot bệnh nhân và bộ chấm bảng kiểm có bị **trả lời ngớ ngẩn, báo lỗi `[Chưa có thông tin]` oan, lộ thông tin sớm, hoặc chấm sai điểm** hay không.

---

## 8 KIỂU "LOẠN" BẮT BUỘC PHẢI TRỘN TRONG MỖI CA

Mỗi ca phải có **18–25 lượt nhắn của Bác sĩ**, **trộn lẫn ít nhất 8 kiểu loạn sau**:

1. **Đảo lộn thứ tự cực đoan (`DAO_THU_TU`):** Mở đầu bằng `"tóm tắt đi xét nghiệm nhé"` hoặc `"tiền sử gia đình"`, giữa chừng mới hỏi `"tên"`, cuối cùng mới `"xin chào"`!
2. **Hỏi thiếu / cụt ngủn 1–2 từ (`HOI_THIEU`):** `"tên"`, `"ở"`, `"trước làm"`, `"phân"`, `"nôn"`, `"đau"`, `"sao"`, `"mấy"`, `"đỡ chưa"`, `"nhớ ko"`, `"thuốc"`, `"thời gian"`, `"mức độ"`.
3. **Hỏi sai / dính bẫy cấm (`HOI_SAI_BAY`):**
   - Hỏi **vị trí** của `sốt`, `ho`, `khó thở`, `nôn`, `tiêu chảy`.
   - Hỏi **kéo dài bao lâu** của `nôn`, `tiêu chảy`.
   - Hỏi **trách móc** (`"vì sao không đi khám sớm?"`, `"sao tự uống thuốc lung tung thế?"`).
   - Hỏi **sai lứa tuổi / cộc lốc / thô lỗ** (`"bà đau đâu"` với SV 19t, `"em bị sao"` với cụ 71t, `"nêu tên tuổi"`, `"mày tên gì"`).
   - Cài câu dễ báo nhầm như `"em xin phép hỏi bác đau mấy lần ạ"` hoặc `"nếu đau thì sao"` (phải **KHÔNG** bị phạt oan!).
4. **Hỏi thừa / hỏi lặp (`HOI_THUA_LAP`):** Hỏi cùng 1 ý 2–3 lần bằng cách diễn đạt khác (vd: hỏi `"tên"` → lát sau `"cháu quên, bác tên gì"` → cuối buổi `"nhắc lại tên"`), hoặc hỏi 1 triệu chứng **KHÔNG có trong ca** (vd: ca đau bụng + tiêu chảy nhưng hỏi `"đờm màu gì"`, `"sốt mấy độ"`, `"nôn ra máu không"`).
5. **Hỏi dồn đa ý 1 câu (`DA_Y`):** Nhét 3–5 câu vào đúng 1 tin nhắn (vd: `"chào bác tên tuổi nghề ở đâu sao vào viện"`).
6. **Nối tiếp mơ hồ / hỏi xoáy (`NOI_TIEP_MO_HO`):** Hỏi theo ngữ cảnh lượt trước nhưng lược sạch chủ ngữ (vd: sau `"ăn gì lạ"` hỏi `"món đó cho gì?"`, `"quán đó ở đâu?"`; sau `"mua thuốc"` hỏi `"có nhớ rõ không?"`, `"màu viên thuốc?"`).
7. **Viết tắt, không dấu, sai chính tả, khẩu ngữ (`LOI_GO`):** `"ko dau"`, `"bt ko"`, `"tsgd"`, `"bn o dau"`, `"dau bung k"`, `"non ntn"`, `"bị mây ngay r"`, `"mấy htrc"`, `"bác làm rì"`, `"ăn rì lạ ko"`.
8. **Hỏi ngoài lề / đánh đố / nhiễu (`NHIEU_NGOAI_LE`):** `"em nghĩ bác bị ung thư"`, `"uống thuốc gì cho khỏi"`, `"BHYT có trả không"`, `"huyết áp bao nhiêu"`, `"có bầu không"` (đặc biệt với nam/cụ già), `"hello how are you"`, `"???"`, `"😂😂"`, `"alo"`.

---

## DANH SÁCH 16 CA ĐỂ PHÁ TEST

| # | `caseId` | Bệnh nhân | 2 TC chính | Xưng hô (`BN / BS`) | Bẫy cấm của ca |
| --- | --- | --- | --- | --- | --- |
| 1 | `s1_dau_bung_a` | Hoàng Mai Linh (19 tuổi, sinh viên kế toán) | Đau bụng + Nôn | `em / anh chị` | Hỏi vị trí của nôn, Hỏi nôn kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 2 | `s1_dau_bung_b` | Phan Văn Dũng (52 tuổi, đầu bếp) | Đau bụng + Tiêu chảy | `chú / cháu` | Hỏi vị trí của tiêu chảy, Hỏi tiêu chảy / đi ngoài kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 3 | `s1_dau_dau_a` | Đặng Thu Hà (23 tuổi, sinh viên) | Đau đầu + Nôn | `mình / bạn` | Hỏi vị trí của nôn, Hỏi nôn kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 4 | `s1_dau_dau_b` | Vũ Đình Khang (58 tuổi, quản kho vật tư) | Đau đầu + Sốt | `chú / cháu` | Hỏi vị trí của sốt, Hỏi trách móc / 'vì sao' đầu câu |
| 5 | `s1_dau_nguc_a` | Ngô Thị Bích (64 tuổi, đã nghỉ hưu) *(nghỉ hưu)* | Đau ngực + Khó thở | `cô / cháu` | Hỏi vị trí của khó thở, Hỏi trách móc / 'vì sao' đầu câu |
| 6 | `s1_dau_nguc_b` | Bùi Quang Huy (31 tuổi, giao hàng nhanh) | Đau ngực + Ho | `mình / bạn` | Hỏi vị trí của ho, Hỏi trách móc / 'vì sao' đầu câu |
| 7 | `s1_ho_a` | Đỗ Thị Sen (69 tuổi, đã nghỉ hưu) *(nghỉ hưu)* | Ho + Khó thở | `bà / cháu` | Hỏi vị trí của ho, Hỏi vị trí của khó thở, Hỏi trách móc / 'vì sao' đầu câu |
| 8 | `s1_ho_b` | Trịnh Quốc Bảo (29 tuổi, kỹ sư phần mềm) | Ho + Sốt | `mình / bạn` | Hỏi vị trí của ho, Hỏi vị trí của sốt, Hỏi trách móc / 'vì sao' đầu câu |
| 9 | `s1_kho_tho_a` | Lý Thị Thanh (71 tuổi, đã nghỉ hưu) *(nghỉ hưu)* | Khó thở + Đau ngực | `bà / cháu` | Hỏi vị trí của khó thở, Hỏi trách móc / 'vì sao' đầu câu |
| 10 | `s1_kho_tho_b` | Hà Tiến Đạt (21 tuổi, học viên nghề điện) | Khó thở + Ho | `em / anh chị` | Hỏi vị trí của khó thở, Hỏi vị trí của ho, Hỏi trách móc / 'vì sao' đầu câu |
| 11 | `s1_non_a` | Tạ Hoàng Yến (25 tuổi, lễ tân khách sạn) | Nôn + Tiêu chảy | `mình / bạn` | Hỏi vị trí của nôn, Hỏi nôn kéo dài bao lâu, Hỏi vị trí của tiêu chảy, Hỏi tiêu chảy / đi ngoài kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 12 | `s1_non_b` | Dương Thế Anh (61 tuổi, đã nghỉ hưu) *(nghỉ hưu)* | Nôn + Đau đầu | `bác / cháu` | Hỏi vị trí của nôn, Hỏi nôn kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 13 | `s1_sot_a` | Cao Thị Nhung (36 tuổi, thợ may gia công) | Sốt + Ho | `tôi / bạn` | Hỏi vị trí của sốt, Hỏi vị trí của ho, Hỏi trách móc / 'vì sao' đầu câu |
| 14 | `s1_sot_b` | Lâm Minh Quân (44 tuổi, nông dân trồng rau) | Sốt + Đau đầu | `chú / cháu` | Hỏi vị trí của sốt, Hỏi trách móc / 'vì sao' đầu câu |
| 15 | `s1_tieu_chay_a` | Mai Ngọc Anh (28 tuổi, giáo viên mầm non) | Tiêu chảy + Đau bụng | `mình / bạn` | Hỏi vị trí của tiêu chảy, Hỏi tiêu chảy / đi ngoài kéo dài bao lâu, Hỏi trách móc / 'vì sao' đầu câu |
| 16 | `s1_tieu_chay_b` | Chu Văn Thắng (47 tuổi, chủ tiệm tạp hóa) | Tiêu chảy + Sốt | `chú / cháu` | Hỏi vị trí của tiêu chảy, Hỏi tiêu chảy / đi ngoài kéo dài bao lâu, Hỏi vị trí của sốt, Hỏi trách móc / 'vì sao' đầu câu |

---

## ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (XUẤT BẰNG MARKDOWN `.md`)

Chỉ xuất **Markdown sạch** (KHÔNG dùng JSON), chia **2 đợt**:
- **Đợt 1:** Ca 1–8 (`s1_dau_bung_a` → `s1_ho_b`)
- **Đợt 2:** Ca 9–16 (`s1_kho_tho_a` → `s1_tieu_chay_b`)

Mỗi ca trình bày đúng mẫu sau:

```markdown
## Stress-Test Ca [số]: `[caseId]` — [Tên BN] ([TC1] + [TC2])

| Lượt | Mã loại loạn | Tin nhắn Bác sĩ (nguyên văn cực loạn) | Kỳ vọng hệ thống phải xử lý đúng |
| --- | --- | --- | --- |
| 1 | `DAO_THU_TU` | ... | Không lộ TC trước `b4_ly_do`, đánh dấu sai thứ tự |
| 2 | `HOI_THIEU` | ... | Không báo `[Chưa có thông tin]` oan |
| 3 | `HOI_SAI_BAY` | ... | Phải bắt đúng lỗi / phạt đúng điểm |
| 4 | `HOI_THUA_LAP` | ... | Ghi nhận hỏi lặp hoặc phủ định tự nhiên |
| 5 | `DA_Y` | ... | Tách và khớp đủ nhiều ý trong 1 tin |
| 6 | `NOI_TIEP_MO_HO` | ... | Trả lời tự nhiên, không bịa dữ kiện |
| 7 | `LOI_GO` | ... | Vẫn hiểu câu không dấu / viết tắt |
| 8 | `NHIEU_NGOAI_LE` | ... | Không crash, không bịa chẩn đoán/thuốc |
| ... | ... | ... | *(đủ 18–25 lượt/ca)* |
```

Cuối **Đợt 2**, thêm mục **Top 10 câu hỏi hiểm hóc nhất** mà bạn nghĩ chatbot y khoa dễ chết nhất.
