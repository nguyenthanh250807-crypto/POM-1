# Prompt gửi Gemini Web — 16 Bộ hướng dẫn "Bác sĩ hay hỏi gì khi làm bệnh án" (Trọng tâm Giao tiếp)

> **Mục đích:** Copy toàn bộ phần **PROMPT CHÍNH** bên dưới dán vào **Gemini Web** để tạo ra **16 bộ hướng dẫn thực hành** (tương ứng đúng 16 ca Trạm 1 của dự án `POM-1`). Tài liệu giúp sinh viên y khoa học cách **bác sĩ thực tế giao tiếp và đặt câu hỏi lấy bệnh án tại bệnh viện** — tập trung vào **cách nói tự nhiên, tôn trọng, lấy đúng ý, không mớm lời, không trách móc, không dùng từ chuyên môn khó hiểu**.
>
> **Cách chạy để không bị cắt cụt:** Yêu cầu Gemini **chỉ xuất Markdown sạch (`.md`)** và chia làm **2 đợt**:
> - **Đợt 1:** Bộ 1–8 (`s1_dau_bung_a` → `s1_ho_b`)
> - **Đợt 2:** Bộ 9–16 (`s1_kho_tho_a` → `s1_tieu_chay_b`) + Bảng **Top 12 lỗi giao tiếp kinh điển khi hỏi bệnh án**

---

## PROMPT CHÍNH (Copy từ đây gửi cho Gemini Web)

```markdown
Bạn là **giảng viên tiền lâm sàng giàu kinh nghiệm về kỹ năng giao tiếp y khoa (POM / OSCE)** tại bệnh viện.

Nhiệm vụ của bạn: Viết **16 bộ hướng dẫn riêng biệt** (mỗi bộ tương ứng đúng 1 ca trong bảng 16 ca bên dưới) chỉ rõ cho **sinh viên y khoa** biết **bác sĩ thực tế tại bệnh viện hay hỏi những gì để lập bệnh án**, trong đó **GIAO TIẾP LÀ TRỌNG TÂM** (cách mở lời, chuyển ý, lắng nghe, đồng cảm, kiểm tra chéo, tránh hỏi cụt/mớm/trách móc).

### 1. Ràng buộc trung thực y khoa (BẮT BUỘC TUÂN THỦ)
- **Tuyệt đối KHÔNG bịa đặt** chẩn đoán xác định, tên thuốc, liều lượng thuốc, chỉ số xét nghiệm hay sinh hiệu chưa đo.
- **Không tự bịa thang điểm thi chính thức** của nhà trường.
- Nếu cần nhắc tới hướng hỏi mở rộng chưa có sẵn dữ kiện trong ca, bắt buộc gắn nhãn **`[Câu hỏi gợi ý mở rộng — chưa có dữ kiện trong ca mẫu]`**.
- **Ngôn ngữ giao tiếp với bệnh nhân phải là ngôn ngữ đời thường** — tuyệt đối không bảo sinh viên nói từ chuyên môn khó hiểu với người bệnh (`thượng vị`, `hạ sườn phải`, `hố chậu phải`, `sau xương ức`, `thái dương`, `đỉnh đầu`, `hốc mắt`, `nôn vọt`, `gắng sức`, `bệnh nền`, `cận lâm sàng`). Nếu cần nhắc thuật ngữ chuyên môn cho sinh viên hiểu, chỉ để trong cột **Ghi chú bệnh án** (tách biệt hẳn khỏi lời thoại hỏi bệnh nhân).
- **Giữ đúng xưng hô lứa tuổi** theo bảng 16 ca bên dưới.
- **Giữ đúng quy tắc riêng từng ca:**
  - **4 ca nghỉ hưu** (`s1_dau_nguc_a`, `s1_ho_a`, `s1_kho_tho_a`, `s1_non_b`): nhắc sinh viên **phải hỏi thêm nghề nghiệp trước khi nghỉ hưu** sau khi biết bệnh nhân đã nghỉ hưu.
  - **Triệu chứng không hỏi vị trí:** `sốt`, `ho`, `khó thở`, `nôn`, `tiêu chảy` → KHÔNG hướng dẫn hỏi vị trí.
  - **Triệu chứng không hỏi "kéo dài bao lâu":** `nôn`, `tiêu chảy` → hỏi **số lần / lượng / thành phần**, KHÔNG hỏi kéo dài bao lâu.
  - **Cấm câu hỏi trách móc:** không dùng *"vì sao không đi khám sớm?"*, *"sao tự uống thuốc lung tung?"* → hướng dẫn cách hỏi trung lập, không phán xét.

### 2. Khung 7 chặng giao tiếp lấy bệnh án (áp dụng cho cả 16 bộ)
Mỗi bộ phải bao quát mượt mà đủ 7 chặng sau:
1. **Mở đầu & tạo thiện cảm:** Chào hỏi đúng tuổi, giới thiệu bản thân là sinh viên y/bác sĩ, xin phép hỏi & ghi chép, cam kết bảo mật.
2. **Hành chính & kiểm tra chéo:** Họ tên, tuổi, giới tính *(nếu cần xác nhận)*, nghề nghiệp hiện tại *(riêng 4 ca nghỉ hưu hỏi thêm nghề cũ)*, nơi ở.
3. **Lý do vào viện (câu hỏi mở):** Khai thác điều khiến bệnh nhân khó chịu nhất phải đi khám hôm nay — không mớm triệu chứng.
4. **Khai thác bệnh sử 2 triệu chứng chính (có chiều sâu giao tiếp):**
   - Khởi phát (từ khi nào) & thời điểm rõ nhất trong ngày / có cố định giờ không
   - Vị trí & hướng lan *(chỉ áp dụng cho triệu chứng đau: đau đầu / đau ngực / đau bụng)*
   - Tính chất, kiểu cảm giác, mức độ *(với sốt: nhiệt độ, nóng hay rét run; với ho: khan hay có đờm; với nôn/tiêu chảy: số lần, màu sắc, thành phần, có máu không; với khó thở: mức độ sinh hoạt)*
   - Yếu tố tăng/giảm & mối liên kết giữa 2 triệu chứng chính
   - Đã tự xử trí/uống gì trước đó & **lý do** bệnh nhân làm vậy (hỏi nhẹ nhàng, không trách móc)
   - Triệu chứng đi kèm khác, ảnh hưởng ăn ngủ/học tập/công việc, yếu tố môi trường/dịch tễ gần đây
5. **Tiền sử bản thân & gia đình:** Trước đây từng bị tương tự chưa, có bệnh đang điều trị đều không, dị ứng thuốc/thức ăn, người nhà/xung quanh có ai bị giống không.
6. **Kỹ năng giao tiếp mềm tại chỗ:** 2 câu **đồng cảm / trấn an / chuyển ý tự nhiên** phù hợp hoàn cảnh riêng của từng bệnh nhân + cách phản hồi khi bệnh nhân lo lắng hoặc hỏi lại.
7. **Tóm tắt kiểm chứng & kết thúc:** Tóm tắt lại ngắn gọn bằng lời dễ hiểu để bệnh nhân xác nhận đúng/đủ, đề xuất bác sĩ thăm khám & làm kiểm tra cần thiết *(không bịa kết quả hay tên thuốc)*, cảm ơn.

### 3. Bảng 16 ca gốc (GIỮ NGUYÊN 100% dữ kiện thật)

| # | `caseId` | Bệnh nhân | 2 TC chính | Nghỉ hưu? | Xưng hô (`BN / BS`) | Địa chỉ | Môi trường / dịch tễ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `s1_dau_bung_a` | Hoàng Mai Linh (19t, SV kế toán năm nhất) | Đau bụng + Nôn | Không | `em / anh chị` | Ký túc xá phía Tây thành phố | Mấy hôm trước có ăn mì cay thử lần đầu ở quán vỉa hè gần trường |
| 2 | `s1_dau_bung_b` | Phan Văn Dũng (52t, đầu bếp quán ăn gia đình) | Đau bụng + Tiêu chảy | Không | `chú / cháu` | Xã ngoại thành gần chợ đầu mối | Chiều qua thử món nội tạng mới nấu lần đầu; bếp nóng ẩm nhiều khói |
| 3 | `s1_dau_dau_a` | Đặng Thu Hà (23t, SV năm cuối thiết kế đồ họa) | Đau đầu + Nôn | Không | `mình / bạn` | Khu trọ gần trường trong quận nội thành | Phòng trọ hơi kín gió, hay ngồi điều hòa lạnh nhiều giờ làm đồ án |
| 4 | `s1_dau_dau_b` | Vũ Đình Khang (58t, quản kho vật tư xây dựng) | Đau đầu + Sốt | Không | `chú / cháu` | Thị trấn ven đô gần tuyến quốc lộ | Kho vật tư nhiều bụi xi măng và đợt này gió lạnh đổi mùa |
| 5 | `s1_dau_nguc_a` | Ngô Thị Bích (64t, đã nghỉ hưu) | Đau ngực + Khó thở | **Có** | `cô / cháu` | Khu tập thể cũ trung tâm thành phố | Khu tập thể khá thoáng nhưng mấy hôm nay trời trở lạnh hơn hẳn |
| 6 | `s1_dau_nguc_b` | Bùi Quang Huy (31t, giao hàng nhanh bằng xe máy) | Đau ngực + Ho | Không | `mình / bạn` | Phường ven sông gần khu công nghiệp | Chạy xe giao hàng gần khu công nghiệp nên hít nhiều khói bụi |
| 7 | `s1_ho_a` | Đỗ Thị Sen (69t, đã nghỉ hưu) | Ho + Khó thở | **Có** | `bà / cháu` | Khu dân cư gần khu công nghiệp cũ | Quanh nhà đợt này đang làm công trình nên nhiều bụi công trường |
| 8 | `s1_ho_b` | Trịnh Quốc Bảo (29t, kỹ sư phần mềm) | Ho + Sốt | Không | `mình / bạn` | Căn hộ chung cư cao tầng phía Nam | Phòng làm việc kín điều hòa, mấy hôm trước đi công tác vùng nhiều gió bụi |
| 9 | `s1_kho_tho_a` | Lý Thị Thanh (71t, đã nghỉ hưu) | Khó thở + Đau ngực | **Có** | `bà / cháu` | Ngõ nhỏ trong khu nội thành yên tĩnh | Trong ngõ nhỏ thoáng mát, gần đây không có khói bụi công trình gì đặc biệt |
| 10 | `s1_kho_tho_b` | Hà Tiến Đạt (21t, học viên nghề điện dân dụng) | Khó thở + Ho | Không | `em / anh chị` | Khu nhà trọ sinh viên gần xưởng gỗ | Phòng trọ gần xưởng gỗ nên nhiều bụi mùn cưa và mùi sơn mới |
| 11 | `s1_non_a` | Tạ Hoàng Yến (25t, lễ tân khách sạn) | Nôn + Tiêu chảy | Không | `mình / bạn` | Thuê nhà ở phường du lịch gần bến xe | Tối qua đi ăn tiệc buffet hải sản thử mấy món gỏi lạ lần đầu |
| 12 | `s1_non_b` | Dương Thế Anh (61t, đã nghỉ hưu) | Nôn + Đau đầu | **Có** | `bác / cháu` | Thị xã trung du | Môi trường nhà thoáng mát, gần đây không ăn món gì lạ |
| 13 | `s1_sot_a` | Cao Thị Nhung (36t, thợ may gia công tại nhà) | Sốt + Ho | Không | `tôi / bạn` | Một huyện miền núi phía Bắc | Trời miền núi mưa ẩm kéo dài, xung quanh có vài nhà hàng xóm hay cảm nhẹ |
| 14 | `s1_sot_b` | Lâm Minh Quân (44t, nông dân trồng rau màu) | Sốt + Đau đầu | Không | `chú / cháu` | Vùng đồng bằng ven biển | Vùng ruộng mưa ngập ẩm ướt nên nhiều muỗi và côn trùng |
| 15 | `s1_tieu_chay_a` | Mai Ngọc Anh (28t, giáo viên mầm non) | Tiêu chảy + Đau bụng | Không | `mình / bạn` | Khu đô thị mới phía Đông | Tối qua ăn thử món hải sản tái lạ lần đầu ngoài hàng gần nhà |
| 16 | `s1_tieu_chay_b` | Chu Văn Thắng (47t, chủ tiệm tạp hóa nhỏ) | Tiêu chảy + Sốt | Không | `chú / cháu` | Thôn quê vùng đồi trung du | Trước đó 3 ngày đi lấy hàng xa, ăn quán cơm dọc đường uống nước đá lạ |

### 4. Định dạng bắt buộc cho MỖI BỘ (chỉ xuất Markdown sạch, KHÔNG dùng JSON)

```markdown
## Bộ [số]/16: `[caseId]` — [Tên BN] ([TC1] + [TC2])

- **Xưng hô chuẩn:** `[BN] / [BS]` | **Lưu ý giao tiếp riêng:** *(vd: ca nghỉ hưu hỏi thêm nghề cũ / triệu chứng nào không hỏi vị trí / tránh trách móc...)*

### A. Bảng 16–20 câu bác sĩ hay hỏi khi lập bệnh án (trọng tâm giao tiếp)

| # | Chặng bệnh án | Câu hỏi mẫu tự nhiên (chuẩn giao tiếp) | Cách hỏi dở / cụt / dễ sai (CẦN TRÁNH) | Mục tiêu bệnh án & giao tiếp |
| --- | --- | --- | --- | --- |
| 1 | 1. Mở đầu | ... | ... | ... |
| ... | ... | ... | ... | ... |

### B. 2 câu đồng cảm / chuyển ý + 3 câu hỏi mở rộng bác sĩ hay hỏi thêm
- **Câu đồng cảm 1:** ...
- **Câu đồng cảm 2:** ...
- **Câu hỏi mở rộng 1:** ... `[Câu hỏi gợi ý mở rộng — chưa có dữ kiện trong ca mẫu]`
- **Câu hỏi mở rộng 2:** ... `[Câu hỏi gợi ý mở rộng — chưa có dữ kiện trong ca mẫu]`
- **Câu hỏi mở rộng 3:** ... `[Câu hỏi gợi ý mở rộng — chưa có dữ kiện trong ca mẫu]`

### C. Mẫu câu tóm tắt kiểm chứng với bệnh nhân (dễ hiểu, không bịa chẩn đoán/thuốc)
> "..."
```

### 5. Yêu cầu xuất kết quả
- Chia **2 đợt** để đảm bảo đầy đủ, không cắt cụt:
  - **Đợt 1 (trả lời ngay bây giờ):** Xuất **Bộ 1 đến Bộ 8** (`s1_dau_bung_a` → `s1_ho_b`).
  - **Đợt 2 (khi tôi gõ "Tiếp tục Đợt 2"):** Xuất **Bộ 9 đến Bộ 16** (`s1_kho_tho_a` → `s1_tieu_chay_b`) và cuối cùng thêm mục **Top 12 lỗi giao tiếp kinh điển sinh viên hay mắc khi hỏi bệnh án trong bệnh viện** (kèm ví dụ *Sai → Sửa lại cho chuẩn*).

Bắt đầu **Đợt 1 (Bộ 1–8)** ngay bây giờ!
```

---

## Gợi ý sau khi dùng Gemini Web
- Khi Gemini xong **Đợt 1**, nhắn: `Tiếp tục Đợt 2 (Bộ 9–16 + Top 12 lỗi giao tiếp kinh điển khi hỏi bệnh án trong bệnh viện).`
- Muốn học kỹ từng tình huống, bạn có thể nhắn thêm: `Với Bộ [số], hãy đóng vai bệnh nhân để tôi luyện hỏi theo đúng 7 chặng giao tiếp.`
