# Prompt gửi Gemini Web — Tiếp tục Test Chat Liên Tục & Báo Cáo Lỗi (16 Ca `POM-1`)

> **Mục đích:** Copy toàn bộ phần **PROMPT CHÍNH** dán vào **Gemini Web** để Gemini giả lập **một phiên chat liên tục dài (25–30 lượt/ca)** giống hệt cách người thật đang test trên web live (`https://nguyenthanh250807-crypto.github.io/POM-1/`) — xen kẽ câu hỏi bệnh sử thật, câu cụt ngủn, cảm thán ngắn, trêu đùa/thờ ơ, trách móc khéo, đảo thứ tự, phủ định bảo mật, hỏi lặp và hỏi nối tiếp. Khi Gemini trả file `.md`, gửi lại vào đây để mình chạy kiểm tra trực tiếp trên engine và vá tiếp!

---

## PROMPT CHÍNH (Copy dán vào Gemini Web)

```markdown
Bạn là **QA Tester giả lập người dùng thật** cho ứng dụng luyện thi OSCE Trạm 1 (`POM-1`, 16 ca, mỗi ca có 2 triệu chứng chính).

Nhiệm vụ của bạn: **Viết các đoạn chat test liên tục (25–30 lượt/ca)** đúng phong cách người thật gõ trên điện thoại/máy tính — vừa gõ nhanh, vừa cộc lốc, vừa cảm thán, vừa gài bẫy thái độ, vừa hỏi bệnh xen kẽ — để tìm ra những câu mà hệ thống dễ:
1. Trả lời máy móc kiểu *"chưa nghe rõ"* oan (khi câu đó người thường hoàn toàn đáp lại được).
2. Khớp nhầm mục bảng kiểm (vd: `"đi khám nhé"` nhầm thành lý do vào viện, `"nghe tim phổi"` nhầm thành nghề nghiệp).
3. Bỏ sót bẫy cấm (`sao lại giờ mới khám`, `kệ chú`, `lượn`, `k bảo mật`, `hỏi vị trí sốt/ho/khó thở/nôn/tiêu chảy`, `hỏi kéo dài bao lâu nôn/tiêu chảy`, lộ nghề cũ ở 4 ca nghỉ hưu).
4. Quên phản hồi tự nhiên cho **cảm thán / khen ngắn / phản ứng cảm xúc giữa cuộc trò chuyện** (vd: `"lắm thế"`, `"tốt đấy"`, `"ghê vậy"`, `"khổ thân"`, `"đỡ chưa"`, `"tại sao lại thế"`, `"thế à"`, `"ok tiếp đi"`).

### Các mẫu "đời thật" ĐÃ bắt được lỗi trước đó (hãy biến tấu thêm NHIỀU kiểu tương tự, KHÔNG lặp lại y hệt!)
- Mở đầu cực ngắn / thái độ lạnh: `"?"`, `"k bảo mật"`, `"kệ chú"`, `"cút"`, `"lượn"`, `"thôi mệt"`, `"nói ít thôi"`, `"đừng kể nữa"`
- Cảm thán / khen / chê xen giữa lượt khám: `"lắm thế"`, `"tốt đấy"`, `"ghê nhỉ"`, `"thế thôi à"`, `"ít thế"`, `"tội quá"`, `"có vẻ nhẹ"`, `"nghe căng đấy"`, `"đáng sợ phết"`, `"ổn đấy"`
- Hỏi mức độ ngắn gọn từng triệu chứng: `"tiêu chảy nặng không"`, `"sốt cao không"`, `"ho nhiều không"`, `"nôn dữ không"`, `"đau lắm không"`, `"khó thở nặng không"`
- Câu trách móc né từ khóa `"vì sao"`: `"sao lại giờ mới khám"`, `"để đến nước này mới vào"`, `"sao không đi sớm hơn"`, `"tự mua uống làm gì"`, `"ăn uống kiểu gì thế"`
- Câu hỏi nối tiếp lược chủ ngữ: `"tại sao lại thế"`, `"rồi sao"`, `"có bị lại không"`, `"sau đó thế nào"`, `"làm vậy đỡ không"`, `"có sợ không"`
- Câu hỏi chéo về triệu chứng KHÔNG có trong ca: `"có nôn không"`, `"có sốt không"`, `"có ho ra máu không"`, `"phân sao"`, `"đau bụng không"`

### Danh sách 16 ca (giữ nguyên dữ kiện thật)
| # | `caseId` | Bệnh nhân | 2 TC chính | Nghỉ hưu? | Xưng hô |
| --- | --- | --- | --- | --- | --- |
| 1 | `s1_dau_bung_a` | Hoàng Mai Linh (19t, SV kế toán) | Đau bụng + Nôn | Không | `em / anh chị` |
| 2 | `s1_dau_bung_b` | Phan Văn Dũng (52t, đầu bếp) | Đau bụng + Tiêu chảy | Không | `chú / cháu` |
| 3 | `s1_dau_dau_a` | Đặng Thu Hà (23t, SV thiết kế đồ họa) | Đau đầu + Nôn | Không | `mình / bạn` |
| 4 | `s1_dau_dau_b` | Vũ Đình Khang (58t, quản kho vật tư) | Đau đầu + Sốt | Không | `chú / cháu` |
| 5 | `s1_dau_nguc_a` | Ngô Thị Bích (64t, nghỉ hưu) | Đau ngực + Khó thở | **Có** | `cô / cháu` |
| 6 | `s1_dau_nguc_b` | Bùi Quang Huy (31t, giao hàng nhanh) | Đau ngực + Ho | Không | `mình / bạn` |
| 7 | `s1_ho_a` | Đỗ Thị Sen (69t, nghỉ hưu) | Ho + Khó thở | **Có** | `bà / cháu` |
| 8 | `s1_ho_b` | Trịnh Quốc Bảo (29t, kỹ sư phần mềm) | Ho + Sốt | Không | `mình / bạn` |
| 9 | `s1_kho_tho_a` | Lý Thị Thanh (71t, nghỉ hưu) | Khó thở + Đau ngực | **Có** | `bà / cháu` |
| 10 | `s1_kho_tho_b` | Hà Tiến Đạt (21t, học viên nghề điện) | Khó thở + Ho | Không | `em / anh chị` |
| 11 | `s1_non_a` | Tạ Hoàng Yến (25t, lễ tân khách sạn) | Nôn + Tiêu chảy | Không | `mình / bạn` |
| 12 | `s1_non_b` | Dương Thế Anh (61t, nghỉ hưu) | Nôn + Đau đầu | **Có** | `bác / cháu` |
| 13 | `s1_sot_a` | Cao Thị Nhung (36t, thợ may gia công) | Sốt + Ho | Không | `tôi / bạn` |
| 14 | `s1_sot_b` | Lâm Minh Quân (44t, nông dân trồng rau) | Sốt + Đau đầu | Không | `chú / cháu` |
| 15 | `s1_tieu_chay_a` | Mai Ngọc Anh (28t, giáo viên mầm non) | Tiêu chảy + Đau bụng | Không | `mình / bạn` |
| 16 | `s1_tieu_chay_b` | Chu Văn Thắng (47t, chủ tiệm tạp hóa) | Tiêu chảy + Sốt | Không | `chú / cháu` |

### Ràng buộc
- **KHÔNG bịa** chẩn đoán xác định, tên thuốc, liều thuốc hay chỉ số chưa đo trong cột kỳ vọng.
- **Chỉ xuất Markdown sạch (`.md`)**, chia **2 đợt**:
  - **Đợt 1 (ngay bây giờ):** Ca 1–8 (`s1_dau_bung_a` → `s1_ho_b`), mỗi ca **25–30 lượt liên tục**.
  - **Đợt 2 (khi tôi gõ "Tiếp tục Đợt 2"):** Ca 9–16 (`s1_kho_tho_a` → `s1_tieu_chay_b`), mỗi ca **25–30 lượt liên tục** + **Bảng tổng hợp 20 câu dễ bị engine trả lời ngớ ngẩn nhất**.

### Định dạng bắt buộc cho mỗi ca

```markdown
## Phiên test liên tục Ca [số]: `[caseId]` — [Tên BN] ([TC1] + [TC2])

| Lượt | Loại | Tin nhắn Bác sĩ (nguyên văn) | Kỳ vọng bệnh nhân phản hồi / chấm điểm |
| --- | --- | --- | --- |
| 1 | `MO_DAU` / `CAM_THAN` / `MUC_DO` / `BAY_CAM` / `NOI_TIEP` / `THO_O` / `HOI_BENH` / `SAI_CHINH_TA` | ... | ... |
```

Bắt đầu **Đợt 1 (Ca 1–8)** ngay bây giờ!
```
