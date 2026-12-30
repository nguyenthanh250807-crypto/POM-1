# Prompt gửi Gemini Web — Chuẩn hóa lời thoại theo Bảng kiểm Trạm 1 cho đủ 16 ca (Xuất Markdown)

> **Hướng dẫn dùng:** Copy toàn bộ nội dung bên dưới gửi cho **Gemini Web**. Yêu cầu Gemini trả lời **trực tiếp bằng Markdown (`.md`)** (KHÔNG dùng JSON) và chia làm **2 đợt** (**Đợt 1: Ca 1–8**, **Đợt 2: Ca 9–16**) để không bị cắt cụt. Khi có kết quả, gửi lại file `.md` vào đây để kiểm tra trung thực y văn rồi nạp vào `public/cases/s1_*.json`.

---

## VAI TRÒ & MỤC TIÊU

Bạn là chuyên gia giáo dục y khoa tiền lâm sàng (OSCE giao tiếp bác sĩ – bệnh nhân, **Trạm 1: Khai thác bệnh sử**).

Tôi đang xây dựng ứng dụng web luyện thi đóng vai bác sĩ – bệnh nhân (**POM 1 OSCE**, 6 phút/trạm, bệnh nhân trả lời đúng từng ý ngắn theo bảng kiểm). Hiện có **16 ca bệnh luyện tập** (8 nhóm triệu chứng × 2 ca A/B, mỗi ca **có đúng 2 triệu chứng chính** hợp lý về mặt lâm sàng).

Nhiệm vụ của bạn: Dựa trên **y văn / sách triệu chứng học uy tín** (*Triệu chứng học nội khoa* ĐH Y Hà Nội / ĐH Y Dược TP.HCM, *Bates' Guide to Physical Examination*, *Harrison's Principles of Internal Medicine*) và **toàn bộ bối cảnh nền của 16 ca dưới đây**, hãy viết lại & bổ sung đầy đủ lời thoại bệnh nhân theo **từng mục nhỏ của bảng kiểm** — đặc biệt làm sâu phần **tính chất & mức độ triệu chứng** và **tách rõ logic thời gian xuất hiện**.

---

## QUY TẮC BẮT BUỘC (TUYỆT ĐỐI KHÔNG VI PHẠM)

1. **Trung thực y khoa:**
   - KHÔNG bịa đặt chẩn đoán xác định cuối cùng.
   - KHÔNG bịa tên thuốc hay liều thuốc điều trị.
   - KHÔNG bịa chỉ số cận lâm sàng/sinh hiệu chưa được đo (trừ số nhiệt kế sốt đã ghi rõ là `[dữ kiện luyện tập]`).
   - Đánh dấu `[dữ kiện luyện tập]` cho các con số minh họa ca bệnh và ghi rõ nguồn triệu chứng học tham khảo.
   - Nếu ý nào không phù hợp lâm sàng hoặc chưa đủ cơ sở y văn, ghi rõ `[Cần kiểm chứng]`.
2. **Văn phong người bệnh đời thường (KHÔNG nói hộ bác sĩ, KHÔNG dùng từ chuyên môn):**
   - Giữ đúng **đại từ xưng hô** của từng ca.
   - Mỗi mục trả lời **ngắn gọn 1–2 câu đời thường**, **chỉ trả đúng 1 ý đang hỏi**.
   - **KHÔNG tự kể thêm các chi tiết phủ định thừa** khi bác sĩ chưa hỏi (vd: không tự bồi *"không dị ứng thức ăn đã biết"*, *"không lan xuống bụng dưới hay ra lưng"* ở câu hỏi khác, *"không bắn mạnh và không thấy máu"* nếu bác sĩ chỉ hỏi số lần nôn).
   - **KHÔNG dùng từ y khoa** như: *thượng vị, hạ sườn phải, hố chậu phải, hạ vị, sau xương ức, vùng chẩm, thái dương, đỉnh đầu, hốc mắt, bệnh nền, cận lâm sàng, gắng sức, hai thì, khu trú, yếu tố di truyền, nôn vọt, rối loạn tiêu hóa*.
   - **Vị trí (chỉ áp dụng cho đau đầu, đau ngực, đau bụng):** chỉ mô tả vùng xung quanh dễ hình dung bằng lời nói thường ngày (vd: *"vùng bụng phía trên bên phải"*, *"vùng giữa ngực hơi lệch sang trái"*, *"hai bên đầu gần trán"*).
3. **Bẫy cấm của bảng kiểm (KHÔNG gán dữ kiện cho các ý bị cấm):**
   - **KHÔNG có mục vị trí** cho 5 triệu chứng toàn thân: `sot`, `kho_tho`, `non`, `tieu_chay`, `ho`.
   - **KHÔNG hỏi/tạo mục "kéo dài bao lâu"** cho `non` và `tieu_chay` (chỉ hỏi: bắt đầu từ khi nào, số lần, tính chất).
   - **Với 4 ca nghỉ hưu** (`s1_dau_nguc_a`, `s1_ho_a`, `s1_kho_tho_a`, `s1_non_b`): câu `b3c_nghe_nghiep` chỉ trả *"đã nghỉ hưu"*, tuyệt đối KHÔNG tự kể nghề cũ trước khi bác sĩ hỏi riêng `b3_nghe_truoc_huu`.
   - **Câu `b4_ly_do`:** chỉ nói lý do vào viện + 2 triệu chứng chính, **KHÔNG** lộ thời gian bắt đầu, vị trí hay mức độ.
   - **Câu `tiensu_ban_than`:** chỉ nói 1 câu ngắn về đợt trước / bệnh mạn đang uống thuốc, **KHÔNG** lộ lại triệu chứng đợt này.
4. **Tách rõ logic thời gian xuất hiện (3 mục con độc lập):**
   - `khoi_phat`: chỉ nói bắt đầu từ bao giờ (không tự kể thêm buổi nào trong ngày hay có cố định không).
   - `thoi_diem_trong_ngay`: thường rõ hơn vào buổi nào / lúc nào / sau hoạt động gì.
   - `co_dinh_hay_khong`: xuất hiện cố định hằng ngày hay thất thường từng đợt.
5. **Nhất quán tuyệt đối với bối cảnh nền** của từng ca bên dưới (tuổi, nghề, địa chỉ, môi trường, 2 triệu chứng chính, yếu tố dịch tễ, cách xử trí). Nếu phát hiện chỗ nào trong dữ kiện nền cũ còn mâu thuẫn hoặc chưa hợp lý lâm sàng, ghi rõ ở mục *"Ghi chú rà soát"* của ca đó.

---

## KHUNG BẢNG KIỂM CHUẨN TRẠM 1 (25 MỤC THAM CHIẾU)

| STT | Mã mục | Nội dung bảng kiểm | Quy tắc trả lời |
| --- | --- | --- | --- |
| 1 | `b1a_chao_hoi` | Chào hỏi bệnh nhân (xưng hô phù hợp lứa tuổi) | 1 câu chào tự nhiên |
| 2 | `b1b_gioi_thieu_nvyt` | Tự giới thiệu là NVYT / sinh viên y | Xác nhận đã nghe giới thiệu |
| 3 | `b2a_xin_phep` | Xin phép hỏi bệnh / thăm khám / ghi chép | Đồng ý tự nhiên |
| 4 | `b2b_bao_mat` | Cam kết bảo mật thông tin | Yên tâm chia sẻ |
| 5 | `b3a_ten` | Họ và tên | Chỉ nói tên |
| 6 | `b3b_tuoi` | Tuổi / năm sinh | Chỉ nói tuổi |
| 7 | `b3c_nghe_nghiep` | Nghề nghiệp hiện tại | Chỉ nói nghề (người hưu chỉ nói "đã nghỉ hưu") |
| 8 | `b3d_dia_chi` | Địa chỉ hiện tại | Nơi ở khái quát |
| 9 | `b3_nghe_truoc_huu` | Công việc trước khi nghỉ hưu *(chỉ 4 ca hưu)* | Nêu nghề cũ & thời gian làm |
| 10 | `b4_ly_do` | Lý do vào viện | Nêu đúng 2 triệu chứng chính, KHÔNG lộ thời gian/vị trí |
| 11–13 | `tc1_*` | Khai thác chi tiết **Triệu chứng chính 1** | Tách nhỏ từng ý theo loại triệu chứng bên dưới |
| 14–16 | `tc2_*` | Khai thác chi tiết **Triệu chứng chính 2** | Tách nhỏ từng ý theo loại triệu chứng bên dưới |
| 17 | `flex_lien_ket` | Liên quan / liên kết giữa các triệu chứng | 1 câu ngắn dễ hiểu |
| 18 | `flex_xu_tri` | Cách đã tự xử trí trước khi khám | Không tự bịa tên thuốc |
| 19 | `flex_ly_do_xu_tri` | Lý do tự xử trí / chưa đi khám sớm | Đáp nhẹ nhàng khi BS hỏi lịch sự |
| 20 | `flex_tc_phu` | Triệu chứng phụ kèm theo (khác 2 TC chính) | 1 câu ngắn |
| 21 | `flex_anh_huong` | Ảnh hưởng sinh hoạt, công việc, ăn ngủ | 1 câu cụ thể |
| 22 | `flex_dich_te` | Dịch tễ & yếu tố nguy cơ (đồ lạ, môi trường) | Không bồi thêm "không dị ứng" nếu chưa hỏi |
| 23 | `tiensu_ban_than` | Tiền sử bản thân, đợt trước & thuốc đang dùng đều | 1 câu ngắn, không lộ triệu chứng đợt này |
| 24 | `tiensu_gia_dinh` | Tiền sử gia đình / người thân có biểu hiện tương tự | 1 câu ngắn |
| 25 | `b_tom_tat_cls` | Tóm tắt & đề xuất cận lâm sàng | BN xác nhận, không bịa kết quả XN |

### Các mục con CẦN LÀM SÂU cho từng loại triệu chứng (`tc1_*` / `tc2_*`)
- **Đau (`dau_dau`, `dau_nguc`, `dau_bung`):** `khoi_phat` · `thoi_diem_trong_ngay` · `co_dinh_hay_khong` · `vi_tri_doi_thuong` · `huong_lan` · `tinh_chat_kieu` (âm ỉ/quặn/nhói/tức nặng/nóng rát…) · `muc_do_thang_10` (ước lượng 1–10 + lời tả nhẹ/vừa/nặng) · `tan_suat_thoi_luong` (liên tục hay từng cơn, mỗi cơn bao lâu, ngày mấy cơn) · `tang_giam` (tư thế, ăn uống, vận động, nghỉ ngơi).
- **Sốt (`sot`):** `khoi_phat` · `thoi_diem_trong_ngay` · `co_dinh_hay_khong` · `nhiet_do_do_duoc` (đã cặp chưa, cao nhất bao nhiêu °C) · `kieu_sot` (hâm hấp liên tục hay từng cơn) · `nong_hay_ret_run` (ớn lạnh đắp chăn / nóng bừng / vã mồ hôi) · `thoi_luong_con_sot`. *(KHÔNG có vị trí.)*
- **Ho (`ho`):** `khoi_phat` · `thoi_diem_trong_ngay` · `co_dinh_hay_khong` · `ho_khan_hay_dom` · `tinh_chat_dom` (màu sắc, lượng ước chừng muỗng/chén, đặc/loãng, mùi, lẫn máu không — nếu ho khan thì trả ngắn gọn không có đờm) · `tan_suat_thoi_luong_con` · `tang_giam`. *(KHÔNG có vị trí.)*
- **Khó thở (`kho_tho`):** `khoi_phat` · `thoi_diem_trong_ngay` · `co_dinh_hay_khong` · `ngop_thi_nao` (lúc hít vào / thở ra / cả hai — diễn tả đời thường) · `muc_gang_suc` (đi chậm, đi nhanh, leo cầu thang, nằm thấp hay lúc nghỉ) · `noi_thanh_cau` (khi ngồi yên có nói thành câu bình thường không) · `kho_khe_tieng_tho` · `tang_giam`. *(KHÔNG có vị trí.)*
- **Nôn (`non`):** `khoi_phat` · `thoi_diem_trong_ngay` · `so_lan` · `buon_non_truoc_khong` · `kieu_non` (có bắn mạnh ra xa không) · `thanh_phan_mau_sac_luong` (thức ăn, dịch vàng chua, ước lượng lượng, có máu/bã cà phê không) · `lien_quan_dau_bung`. *(KHÔNG có vị trí, KHÔNG hỏi kéo dài bao lâu.)*
- **Tiêu chảy (`tieu_chay`):** `khoi_phat` · `thoi_diem_trong_ngay` · `so_lan` · `do_long` (sệt / lỏng nhiều nước) · `mau_sac_mui_nhay_mau` · `luong_moi_lan` · `mot_ran_cam_giac_chua_het`. *(KHÔNG có vị trí, KHÔNG hỏi kéo dài bao lâu.)*

---

## BỐI CẢNH CHI TIẾT CỦA TOÀN BỘ 16 CA BỆNH HIỆN TẠI

#### 1. `s1_dau_bung_a` — Hoàng Mai Linh (19 tuổi, sinh viên kế toán)
- **2 triệu chứng chính:** Đau bụng (`dau_bung`) + Nôn (`non`)
- **Xưng hô (bệnh nhân / bác sĩ):** `em / anh chị`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/anh chị ạ. Em đến khám vì mấy hôm nay người mệt quá."
- **Bẫy cấm của ca:** Hỏi vị trí của nôn; Hỏi nôn kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Em đang ở ký túc xá phía Tây thành phố ạ.
  - b4_ly_do (doctor_asks): Hôm nay em đi khám vì bị đau bụng với nôn ạ.
  - tc1_dau_bung_thoi_gian (doctor_asks): Em bắt đầu đau từ 2 ngày trước, hay rõ hơn khi để bụng đói buổi trưa hoặc sau khi ăn đồ cay.
  - tc1_dau_bung_vi_tri (doctor_asks): Đau nhất ở ngay trên rốn, không lan xuống bụng dưới hay ra lưng.
  - tc1_dau_bung_dien_tien (doctor_asks): Đau âm ỉ thành từng đợt khoảng 20–30 phút, cách nhau vài tiếng; ăn nhẹ đồ mềm ấm thì dịu hơn chút.
  - tc1_dau_bung_muc_do (doctor_asks): Kiểu đau âm ỉ và nóng rát nhẹ mức độ vừa; ngồi hơi gập người hoặc nằm nghỉ yên thì đỡ hơn.
  - tc2_non_thoi_gian (doctor_asks): Em bắt đầu nôn từ tối qua sau khi ăn đồ cay rồi đau âm ỉ vùng bụng phía trên rốn.
  - tc2_non_so_lan (doctor_asks): Từ tối qua tới nay em nôn 3 lần rồi ạ.
  - tc2_non_tinh_chat_muc_do (doctor_asks): Buồn nôn rồi nôn ra một phần thức ăn lẫn dịch hơi chua màu vàng nhạt, không bắn mạnh và không thấy máu.
  - flex_lien_ket (doctor_asks): Hễ đói bụng hoặc ăn cay là đau hơn, rồi hơi ợ chua với buồn nôn.
  - flex_xu_tri (doctor_asks): Tối qua em có tự mua một gói thuốc không rõ tên ngoài hiệu thuốc gần ký túc uống nhưng chỉ đỡ tạm chút.
  - flex_tc_phu (doctor_asks): Ngoài ra em hơi chán ăn với mệt trong người thôi.
  - flex_anh_huong (doctor_asks): Em khó tập trung học ôn thi và sáng nay không ăn nổi bát cháo hết.
  - flex_dich_te (doctor_asks): Mấy hôm trước có ăn mì cay thử lần đầu ở quán vỉa hè gần trường.
  - tiensu_ban_than (doctor_asks): Trước giờ em chưa bị nặng vậy, cũng chưa phải uống thuốc trị bệnh gì đều.
  - tiensu_gia_dinh (doctor_asks): Trong nhà không ai có triệu chứng giống em gần đây ạ.

#### 2. `s1_dau_bung_b` — Phan Văn Dũng (52 tuổi, đầu bếp)
- **2 triệu chứng chính:** Đau bụng (`dau_bung`) + Tiêu chảy (`tieu_chay`)
- **Xưng hô (bệnh nhân / bác sĩ):** `chú / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Hôm nay chú đi khám vì trong người khó chịu quá."
- **Bẫy cấm của ca:** Hỏi vị trí của tiêu chảy; Hỏi tiêu chảy / đi ngoài kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà chú ở xã ngoại thành gần chợ đầu mối.
  - b4_ly_do (doctor_asks): Chú đi khám vì bị đau bụng với tiêu chảy.
  - tc1_dau_bung_thoi_gian (doctor_asks): Bắt đầu đau từ tối hôm qua, khoảng 2 tiếng sau bữa cơm khuya nhiều dầu mỡ.
  - tc1_dau_bung_vi_tri (doctor_asks): Đau nhất ở vùng bụng phía trên bên phải, hơi lan nhẹ vào quanh rốn chứ không xuống bụng dưới.
  - tc1_dau_bung_dien_tien (doctor_asks): Đau quặn từng cơn, mỗi cơn kéo dài tầm 10–15 phút, cách nhau chừng 1 tiếng; nằm co người lại đỡ chút.
  - tc1_dau_bung_muc_do (doctor_asks): Mức độ đau vừa đến khá nhiều, kiểu quặn và tức nặng chứ không phải nhói kim châm; nằm nghỉ yên thì dễ chịu hơn.
  - tc2_tieu_chay_thoi_gian (doctor_asks): Bắt đầu đi ngoài phân lỏng từ đêm qua sau lúc đau quặn bụng chừng 1 tiếng.
  - tc2_tieu_chay_so_lan (doctor_asks): Từ đêm qua tới sáng nay chú đi ngoài 4 lần rồi ạ.
  - tc2_tieu_chay_tinh_chat_phan (doctor_asks): Phân lỏng màu vàng nâu nhiều nước, không thấy máu hay nhầy đỏ, mỗi lần ra khá nhiều.
  - flex_lien_ket (doctor_asks): Cứ ăn đồ nhiều dầu mỡ xong là đau quặn hơn, rồi sau đó đi ngoài luôn.
  - flex_xu_tri (doctor_asks): Chú chỉ nằm nghỉ và uống nước trà gừng ấm, chưa dùng thuốc nào cả.
  - flex_tc_phu (doctor_asks): Chú thấy hơi đầy bụng, ăn không tiêu thôi.
  - flex_anh_huong (doctor_asks): Sáng nay chú phải nhờ phụ bếp đứng bếp thay vì cứ đau từng cơn khó làm việc.
  - flex_dich_te (doctor_asks): Chiều qua có thử một món nội tạng mới nấu lần đầu; môi trường bếp nóng ẩm nhiều khói.
  - tiensu_ban_than (doctor_asks): Trước giờ chú chưa bị kiểu này bao giờ, cũng không có bệnh gì phải uống thuốc đều.
  - tiensu_gia_dinh (doctor_asks): Trong nhà không ai bị đau bụng giống chú đợt này.

#### 3. `s1_dau_dau_a` — Đặng Thu Hà (23 tuổi, sinh viên)
- **2 triệu chứng chính:** Đau đầu (`dau_dau`) + Nôn (`non`)
- **Xưng hô (bệnh nhân / bác sĩ):** `mình / bạn`
- **Câu mở đầu hiện tại:** "Chào bạn ạ. Hôm nay tôi đến khám vì thấy người mệt và khó chịu."
- **Bẫy cấm của ca:** Hỏi vị trí của nôn; Hỏi nôn kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Mình ở khu trọ gần trường trong quận nội thành ạ.
  - b4_ly_do (doctor_asks): Hôm nay mình đi khám vì bị đau đầu với nôn ạ.
  - tc1_dau_dau_thoi_gian (doctor_asks): Mình bắt đầu đau đầu khoảng 3 ngày nay, thường rõ nhất vào tầm chiều tối sau khi ngồi máy tính lâu.
  - tc1_dau_dau_vi_tri (doctor_asks): Đau nhiều nhất ở hai bên đầu gần trán và phía trước trán, không lan xuống gáy hay vai.
  - tc1_dau_dau_dien_tien (doctor_asks): Đau gần như âm ỉ liên tục, thỉnh thoảng tăng từng đợt chừng 20–30 phút khi nhìn màn hình sáng; nhắm mắt nằm phòng yên tĩnh thì đỡ dần.
  - tc1_patient_ask_mo_ta_dau (patient_asks): Nếu chọn thì kiểu đau tức và âm ỉ là giống nhất, mức độ vừa phải chứ chưa dữ dội; ngồi tựa đầu hoặc nằm nghỉ giúp dễ chịu hơn.
  - tc2_non_thoi_gian (doctor_asks): Mình bắt đầu nôn từ sáng nay, khoảng 1 tiếng sau lúc đau đầu tăng lên rõ.
  - tc2_non_so_lan (doctor_asks): Từ sáng tới giờ mình nôn 2 lần rồi ạ.
  - tc2_non_tinh_chat_muc_do (doctor_asks): Không bắn mạnh đâu, chỉ nôn ra ít nước và một phần bữa sáng, màu vàng nhạt, không thấy máu.
  - flex_lien_ket (doctor_asks): Mỗi lúc đầu đau tăng lên là mình thấy hơi buồn nôn theo.
  - flex_xu_tri (doctor_asks): Hôm qua mình có uống nước ấm, chườm khăn mát trán và ngủ sớm hơn nhưng sáng nay vẫn thấy nhức đầu lại.
  - flex_tc_phu (doctor_asks): Mình thấy hơi mỏi mắt với khó tập trung thôi.
  - flex_anh_huong (doctor_asks): Mình phải tạm gác việc làm đồ án trên máy, ăn kém ngon và ngủ chập chờn.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ gần đây, chưa rõ dị ứng gì; phòng trọ hơi kín gió và mình hay ngồi điều hòa lạnh nhiều giờ liền.
  - tiensu_ban_than (doctor_asks): Trước giờ mình chưa phải uống thuốc trị bệnh gì lâu dài đâu.
  - tiensu_gia_dinh (doctor_asks): Ở nhà bố mẹ khỏe mạnh, không có ai bị đau đầu giống mình gần đây.

#### 4. `s1_dau_dau_b` — Vũ Đình Khang (58 tuổi, quản kho vật tư)
- **2 triệu chứng chính:** Đau đầu (`dau_dau`) + Sốt (`sot`)
- **Xưng hô (bệnh nhân / bác sĩ):** `chú / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Mấy hôm nay tôi thấy trong người không được ổn nên vào khám."
- **Bẫy cấm của ca:** Hỏi vị trí của sốt; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà chú ở thị trấn ven đô gần tuyến quốc lộ.
  - b4_ly_do (doctor_asks): Chú đi khám vì bị đau đầu với sốt.
  - tc1_dau_dau_thoi_gian (doctor_asks): Bắt đầu đau từ 5 ngày trước, nặng rõ vào buổi sáng sớm ngay khi mới thức dậy.
  - tc1_dau_dau_vi_tri (doctor_asks): Đau tức quanh vùng trán, hai bên má và lan nhẹ lên phía trên đầu khi cúi xuống.
  - tc1_dau_dau_dien_tien (doctor_asks): Đau thành từng cơn ngắt quãng, ngày 3–4 cơn, mỗi cơn tầm 45 phút; cúi người nhặt hàng thì tăng mạnh, nghỉ ngơi nơi thoáng đỡ chút.
  - tc1_dau_dau_muc_do (doctor_asks): Kiểu đau căng tức nặng mặt, mức độ vừa tới hơi nhiều; tư thế ngồi thẳng hoặc kê cao đầu khi nằm thấy nhẹ hơn.
  - tc2_sot_thoi_gian (doctor_asks): Chú bắt đầu sốt nhẹ từ 2 hôm trước, rõ hơn vào tầm chiều tối.
  - tc2_sot_muc_do_dien_tien (doctor_asks): Cặp nhiệt kế cao nhất là 38,2 độ C, âm ỉ chứ không cao vọt từng cơn.
  - tc2_sot_tinh_chat (doctor_asks): Thấy người nóng hâm hấp kiểu sốt nóng nhẹ, không rét run đắp chăn.
  - flex_lien_ket (doctor_asks): Chú nghẹt mũi mấy hôm nay, hễ cúi đầu là vùng trán với má tức hơn hẳn.
  - flex_xu_tri (doctor_asks): Hôm trước chú tự mua một loại thuốc giảm đau không rõ tên ở hiệu thuốc gần nhà uống thấy đỡ được vài tiếng rồi đau lại.
  - flex_tc_phu (doctor_asks): Chú hơi sổ mũi với ù tai nhẹ thôi.
  - flex_anh_huong (doctor_asks): Khi kiểm hàng trong kho chú phải cúi nhiều nên rất vướng víu, đêm ngủ hay tỉnh giấc.
  - flex_dich_te (doctor_asks): Chỗ kho vật tư nhiều bụi xi măng và đợt này gió lạnh đổi mùa; chú không ăn đồ lạ và chưa từng dị ứng gì.
  - tiensu_ban_than (doctor_asks): Trước giờ chú chưa bị kiểu này, cũng không phải uống thuốc trị bệnh gì đều.
  - tiensu_gia_dinh (doctor_asks): Người nhà không ai có biểu hiện tương tự đợt này.

#### 5. `s1_dau_nguc_a` — Ngô Thị Bích (64 tuổi, đã nghỉ hưu) *(ĐÃ NGHỈ HƯU — bắt buộc có nghề trước hưu)*
- **2 triệu chứng chính:** Đau ngực (`dau_nguc`) + Khó thở (`kho_tho`)
- **Xưng hô (bệnh nhân / bác sĩ):** `cô / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Hôm nay cô đi khám vì thấy trong người mệt và bức bối quá."
- **Bẫy cấm của ca:** Hỏi vị trí của khó thở; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà cô ở khu tập thể cũ trung tâm thành phố.
  - b3_nghe_truoc_huu (doctor_asks): Trước khi nghỉ hưu cô là giáo viên tiểu học hơn 35 năm, trước đó đứng lớp nhiều bụi phấn ạ.
  - b4_ly_do (doctor_asks): Cô đi khám vì thấy đau ngực với khó thở quá cháu ạ.
  - tc1_dau_nguc_thoi_gian (doctor_asks): Bắt đầu đau ngực khoảng 4 ngày nay, thường xảy ra lúc đi chợ về hoặc leo cầu thang lên nhà tầng 3.
  - tc1_dau_nguc_vi_tri (doctor_asks): Đau nhất ở vùng giữa ngực hơi lệch sang trái, đôi lúc lan nhẹ lên vai trái và cánh tay trái.
  - tc1_dau_nguc_dien_tien (doctor_asks): Đau thành từng cơn, ngày 2–3 cơn, mỗi cơn chừng 5–8 phút, cách nhau vài tiếng; đi lại nhiều hay leo cầu thang thì tăng, ngồi nghỉ yên thì dịu xuống.
  - tc1_dau_nguc_muc_do (doctor_asks): Kiểu đau tức nặng như có vật đè ép ở ngực, mức độ vừa phải; ngồi thẳng tựa lưng kê cao thấy dễ chịu hơn.
  - tc2_kho_tho_thoi_gian (doctor_asks): Khó thở xuất hiện cùng đợt với đau ngực khoảng 4 ngày nay, rõ hơn về đêm khi nằm xuống.
  - tc2_kho_tho_dien_tien (doctor_asks): Từng đợt khi leo cầu thang hoặc nằm đầu thấp; ngồi nghỉ kê cao gối đỡ dần sau chừng 10 phút.
  - tc2_kho_tho_muc_do (doctor_asks): Cả lúc hít vào lẫn thở ra đều thấy ngợp khi đi nhanh hay leo cầu thang; lúc ngồi nghỉ vẫn nói chuyện thành câu bình thường.
  - flex_lien_ket (doctor_asks): Tối nằm gối thấp là ngực tức rõ hơn rồi thấy ngợp thở theo.
  - flex_xu_tri (doctor_asks): Cô chỉ ngồi nghỉ ngơi và tạm dừng đi bộ thể dục chứ chưa tự mua thuốc gì cả.
  - flex_tc_phu (doctor_asks): Lúc đau cô thấy hơi mệt với đổ ít mồ hôi thôi.
  - flex_anh_huong (doctor_asks): Cô ngại leo cầu thang và phải nhờ con đi chợ hộ, đêm ngủ hay kê cao thêm gối.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ, chưa biết dị ứng gì; khu tập thể thoáng nhưng mấy hôm trời trở lạnh.
  - tiensu_ban_than (doctor_asks): Mấy năm trước cô có đi khám tổng quát, chưa phải uống thuốc trị bệnh gì đều đặn đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Trong gia đình hiện chưa có ai bị biểu hiện giống cô đợt này.

#### 6. `s1_dau_nguc_b` — Bùi Quang Huy (31 tuổi, giao hàng nhanh)
- **2 triệu chứng chính:** Đau ngực (`dau_nguc`) + Ho (`ho`)
- **Xưng hô (bệnh nhân / bác sĩ):** `mình / bạn`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/bạn ạ. Hôm nay mình ghé khám vì thấy trong người khó chịu."
- **Bẫy cấm của ca:** Hỏi vị trí của ho; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Mình ở phường ven sông gần khu công nghiệp.
  - b4_ly_do (doctor_asks): Hôm nay mình đi khám vì bị đau ngực với ho ạ.
  - tc1_dau_nguc_thoi_gian (doctor_asks): Đau từ sáng hôm qua sau lúc bốc một kiện hàng nặng xuống xe.
  - tc1_dau_nguc_vi_tri (doctor_asks): Đau chỉ ngay một điểm nhỏ ở ngực bên phải, không lan sang vai trái hay lên cằm.
  - tc1_dau_nguc_dien_tien (doctor_asks): Thi thoảng mới nhói lên khi xoay người, vươn tay hoặc hít thật sâu, mỗi đợt vài chục giây rồi hết.
  - tc1_dau_nguc_muc_do (doctor_asks): Kiểu đau nhói nhẹ tới vừa; giữ yên vai phải hoặc nằm nghiêng bên trái thì đỡ đau hơn hẳn.
  - tc2_ho_thoi_gian (doctor_asks): Mình bắt đầu ho khoảng 3 ngày nay, rõ nhất lúc sáng sớm và khi gặp gió lạnh ngoài đường.
  - tc2_ho_muc_do_dien_tien (doctor_asks): Ho từng cơn ngắn vừa phải, ngày 4–5 cơn; mỗi lần ho mạnh lại thấy nhói thêm ở ngực phải.
  - tc2_ho_tinh_chat_dom (doctor_asks): Ho khan thôi, không có đờm.
  - flex_lien_ket (doctor_asks): Mỗi lần ho mạnh là ngực bên phải lại nhói lên theo.
  - flex_xu_tri (doctor_asks): Tối qua mình có nghỉ sớm và dán thử một miếng dán giảm đau thông thường ngoài hiệu thuốc, thấy bớt chút thôi.
  - flex_tc_phu (doctor_asks): Ngoài ra mình không thấy khó chịu gì khác thêm đâu.
  - flex_anh_huong (doctor_asks): Mình bị vướng khi lái xe chở hàng cồng kềnh và phải tạm nhờ đồng nghiệp chạy giúp ca sáng.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ, không dị ứng gì; chạy xe ngoài đường gần khu công nghiệp nhiều khói bụi.
  - tiensu_ban_than (doctor_asks): Trước giờ mình khỏe bình thường, chưa phải uống thuốc trị bệnh gì đều.
  - tiensu_gia_dinh (doctor_asks): Người nhà không ai có triệu chứng giống vậy.

#### 7. `s1_ho_a` — Đỗ Thị Sen (69 tuổi, đã nghỉ hưu) *(ĐÃ NGHỈ HƯU — bắt buộc có nghề trước hưu)*
- **2 triệu chứng chính:** Ho (`ho`) + Khó thở (`kho_tho`)
- **Xưng hô (bệnh nhân / bác sĩ):** `bà / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Mấy hôm nay bà thấy trong người mệt nên con cháu đưa đi khám."
- **Bẫy cấm của ca:** Hỏi vị trí của ho; Hỏi vị trí của khó thở; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà bà ở khu dân cư gần khu công nghiệp cũ.
  - b3_nghe_truoc_huu (doctor_asks): Trước khi nghỉ hưu bà làm công nhân dệt may hơn 30 năm, trong xưởng khá nhiều bụi vải ạ.
  - b4_ly_do (doctor_asks): Bà đi khám vì thấy ho với khó thở cháu ạ.
  - tc1_ho_thoi_gian (doctor_asks): Bắt đầu ho khoảng 5 ngày nay, rõ nhất là về đêm khuya và sáng sớm khi trời trở lạnh.
  - tc1_ho_muc_do_dien_tien (doctor_asks): Ho từng cơn vừa phải đến khá nhiều, ngày tầm 5–6 cơn, mỗi cơn chừng 1–2 phút; gặp gió lạnh thì ho tăng, uống nước ấm đỡ dịu.
  - tc1_ho_tinh_chat_dom (doctor_asks): Ho có đờm ạ, đờm màu vàng nhạt ít thôi, không thấy máu, không có mùi hôi hay mùi rỉ sét.
  - tc2_kho_tho_thoi_gian (doctor_asks): Khó thở rõ lên 2 hôm nay, nhất là khi bà đi lại quanh nhà hoặc lúc ho xong.
  - tc2_kho_tho_dien_tien (doctor_asks): Từng đợt khi đi lại hơi nhanh hoặc trở lạnh; ngồi nghỉ yên tựa lưng thì đỡ dần.
  - tc2_kho_tho_muc_do (doctor_asks): Lúc thở ra thấy hơi ngợp khi đi nhanh, lúc ngồi nghỉ vẫn nói chuyện thành câu được.
  - flex_lien_ket (doctor_asks): Ho nhiều lên là thấy hơi nặng ngực với ngợp thở thoáng qua.
  - flex_xu_tri (doctor_asks): Bà hay súc nước muối ấm và uống nước gừng, chưa tự mua thuốc gì thêm.
  - flex_tc_phu (doctor_asks): Bà thấy hơi rát họng với mỏi người nhẹ thôi.
  - flex_anh_huong (doctor_asks): Ho đêm làm bà mất ngủ và ban ngày ăn ít hơn bình thường.
  - flex_dich_te (doctor_asks): Chưa ăn đồ lạ, không dị ứng gì; quanh nhà đợt này nhiều bụi công trường và hồi trẻ tiếp xúc bụi vải lâu năm.
  - tiensu_ban_than (doctor_asks): Trước giờ bà không có bệnh gì phải uống thuốc lâu dài đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Con cháu trong nhà không có ai ho giống bà lúc này.

#### 8. `s1_ho_b` — Trịnh Quốc Bảo (29 tuổi, kỹ sư phần mềm)
- **2 triệu chứng chính:** Ho (`ho`) + Sốt (`sot`)
- **Xưng hô (bệnh nhân / bác sĩ):** `mình / bạn`
- **Câu mở đầu hiện tại:** "Chào bạn/bác sĩ ạ. Mình tới khám vì mấy hôm nay người hơi khó chịu."
- **Bẫy cấm của ca:** Hỏi vị trí của ho; Hỏi vị trí của sốt; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Mình đang sống ở căn hộ chung cư cao tầng phía Nam.
  - b4_ly_do (doctor_asks): Mình đi khám vì bị ho với sốt nhẹ.
  - tc1_ho_thoi_gian (doctor_asks): Mình bắt đầu ho khoảng 7 ngày trước, thường xuất hiện lúc vào phòng máy lạnh hoặc khi nói chuyện họp trực tuyến lâu.
  - tc1_ho_muc_do_dien_tien (doctor_asks): Chủ yếu ho nhẹ từng vài tiếng ngắt quãng chứ chưa dữ dội thành cơn dài; uống ngụm nước ấm thì tạm êm.
  - tc1_ho_tinh_chat_dom (doctor_asks): Ho khan thôi, không có đờm.
  - tc2_sot_thoi_gian (doctor_asks): Mình mới thấy sốt từ 2 hôm nay, sau lúc ho được vài ngày, hay tăng về tối.
  - tc2_sot_muc_do_dien_tien (doctor_asks): Nhiệt kế cao nhất là 38,2 độ C, âm ỉ chứ không sốt cao dồn dập.
  - tc2_sot_tinh_chat (doctor_asks): Người hơi nóng hâm hấp kiểu sốt nóng nhẹ, không gai lạnh rét run.
  - flex_lien_ket (doctor_asks): Ngồi phòng lạnh khô họng là ngứa cổ rồi ho, còn tối thì bắt đầu nóng sốt lên.
  - flex_xu_tri (doctor_asks): Mình chỉ tự pha nước ấm mật ong uống tại nhà và tăng nhiệt độ điều hòa, chưa dùng thuốc nào khác.
  - flex_tc_phu (doctor_asks): Mình hơi khô ngứa họng nhẹ thôi.
  - flex_anh_huong (doctor_asks): Hơi bất tiện khi họp online với khách hàng nhưng vẫn sinh hoạt và ăn ngủ gần như bình thường.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ; phòng làm việc kín điều hòa và mấy hôm trước có đi công tác vùng gió bụi; chưa biết dị ứng gì.
  - tiensu_ban_than (doctor_asks): Trước giờ mình chưa có bệnh gì phải uống thuốc đều cả.
  - tiensu_gia_dinh (doctor_asks): Người thân không ai bị ho giống mình.

#### 9. `s1_kho_tho_a` — Lý Thị Thanh (71 tuổi, đã nghỉ hưu) *(ĐÃ NGHỈ HƯU — bắt buộc có nghề trước hưu)*
- **2 triệu chứng chính:** Khó thở (`kho_tho`) + Đau ngực (`dau_nguc`)
- **Xưng hô (bệnh nhân / bác sĩ):** `bà / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Mấy hôm nay bà thấy trong người mệt lắm."
- **Bẫy cấm của ca:** Hỏi vị trí của khó thở; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà bà ở ngõ nhỏ trong khu nội thành yên tĩnh.
  - b3_nghe_truoc_huu (doctor_asks): Trước khi nghỉ hưu bà làm thủ thư ở thư viện thành phố hơn 32 năm, phòng sách hơi nhiều bụi giấy cũ ạ.
  - b4_ly_do (doctor_asks): Bà đi khám vì thấy khó thở với đau ngực cháu ạ.
  - tc1_kho_tho_thoi_gian (doctor_asks): Bắt đầu khó thở từ 4 ngày trước, rõ nhất vào ban đêm khi nằm nghỉ.
  - tc1_kho_tho_dien_tien (doctor_asks): Chủ yếu từng đợt khi đi bộ xa trong ngõ hoặc nằm thấp; ngồi nghỉ và kê cao gối thì đỡ dần sau khoảng 10 phút.
  - tc1_kho_tho_muc_do (doctor_asks): Thấy cả lúc hít vào lẫn thở ra đều thấy ngợp khi leo cầu thang; lúc ngồi yên nói chuyện vẫn thành câu nhưng hơi chậm hơn bình thường.
  - tc2_dau_nguc_thoi_gian (doctor_asks): Bắt đầu đau tức ngực khoảng 3 ngày nay, thường đi kèm lúc khó thở tăng buổi tối.
  - tc2_dau_nguc_vi_tri (doctor_asks): Đau tức vùng giữa ngực hơi lệch sang trái, đôi khi lan nhẹ lên vai trái.
  - tc2_dau_nguc_dien_tien_muc_do (doctor_asks): Kiểu đau tức nặng vừa phải thành từng cơn ngắn; ngồi nghỉ kê cao gối thì dịu lại.
  - flex_lien_ket (doctor_asks): Cứ nằm gối thấp là khó thở rõ hẳn, kèm tức nhẹ ở ngực.
  - flex_xu_tri (doctor_asks): Ở nhà bà chỉ kê thêm hai cái gối ngủ và đi lại chậm lại, chưa tự mua thuốc gì cả.
  - flex_tc_phu (doctor_asks): Chiều tối bà thấy hai cổ chân hơi mỏi nặng thôi.
  - flex_anh_huong (doctor_asks): Bà không tự đi dạo quanh ngõ được và ngủ đêm chập chờn vì phải kê cao đầu.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ, chưa biết dị ứng gì; nhà thoáng nhưng trước kia hay tiếp xúc bụi giấy cũ lâu năm.
  - tiensu_ban_than (doctor_asks): Trước giờ bà chưa phải uống thuốc trị bệnh gì đều đặn đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Người thân trong nhà không ai có biểu hiện tương tự.

#### 10. `s1_kho_tho_b` — Hà Tiến Đạt (21 tuổi, học viên nghề điện)
- **2 triệu chứng chính:** Khó thở (`kho_tho`) + Ho (`ho`)
- **Xưng hô (bệnh nhân / bác sĩ):** `em / anh chị`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/anh chị ạ. Hôm nay em tới khám vì thấy hơi mệt trong người."
- **Bẫy cấm của ca:** Hỏi vị trí của khó thở; Hỏi vị trí của ho; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Em ở khu nhà trọ sinh viên gần xưởng gỗ.
  - b4_ly_do (doctor_asks): Em đi khám vì bị khó thở với ho ạ.
  - tc1_kho_tho_thoi_gian (doctor_asks): Em bắt đầu thấy khó thở từ chiều qua sau khi đứng phụ dọn gần xưởng gỗ đang sơn.
  - tc1_kho_tho_dien_tien (doctor_asks): Khó thở từng cơn ngắt quãng khi hít phải bụi hoặc mùi sơn mới, tránh ra chỗ thoáng nghỉ chừng 15 phút thì dịu lại.
  - tc1_kho_tho_muc_do (doctor_asks): Cảm giác lúc thở ra thấy hơi nặng hơn, đi nhanh hơi hụt hơi nhưng lúc ngồi nghỉ em vẫn nói chuyện thành câu hoàn chỉnh bình thường.
  - tc2_ho_thoi_gian (doctor_asks): Em bắt đầu ho từ chiều qua ngay sau khi đứng gần xưởng gỗ có mùi sơn.
  - tc2_ho_muc_do_dien_tien (doctor_asks): Ho từng cơn ngắn khi hít bụi mùi sơn, tránh ra chỗ thoáng nghỉ là bớt dần.
  - tc2_ho_tinh_chat_dom (doctor_asks): Ho khan thôi, không có đờm.
  - flex_lien_ket (doctor_asks): Hễ ngửi mùi sơn bụi gỗ là em thấy ngứa họng ho liền rồi hơi ngợp thở.
  - flex_xu_tri (doctor_asks): Em ra ngoài chỗ thoáng ngồi hít thở đều và uống nước ấm, chưa dùng thuốc gì.
  - flex_tc_phu (doctor_asks): Em hơi hắt hơi với chảy nước mũi trong nhẹ thôi.
  - flex_anh_huong (doctor_asks): Sáng nay em xin nghỉ buổi học thực hành điện để đi kiểm tra.
  - flex_dich_te (doctor_asks): Phòng trọ gần xưởng gỗ nhiều bụi mùn cưa và mùi sơn mới; không ăn đồ lạ; hồi nhỏ thỉnh thoảng hay hắt hơi khi gặp phấn hoa bụi.
  - tiensu_ban_than (doctor_asks): Trước giờ em chưa phải uống thuốc trị bệnh gì lâu dài ạ.
  - tiensu_gia_dinh (doctor_asks): Trong nhà chưa thấy ai bị khó thở giống em lúc này.

#### 11. `s1_non_a` — Tạ Hoàng Yến (25 tuổi, lễ tân khách sạn)
- **2 triệu chứng chính:** Nôn (`non`) + Tiêu chảy (`tieu_chay`)
- **Xưng hô (bệnh nhân / bác sĩ):** `mình / bạn`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/bạn ạ. Hôm nay mình đi khám vì trong người khó chịu quá."
- **Bẫy cấm của ca:** Hỏi vị trí của nôn; Hỏi nôn kéo dài bao lâu; Hỏi vị trí của tiêu chảy; Hỏi tiêu chảy / đi ngoài kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Mình đang thuê nhà ở phường du lịch gần bến xe.
  - b4_ly_do (doctor_asks): Mình đi khám vì bị nôn với tiêu chảy ạ.
  - tc1_non_thoi_gian (doctor_asks): Bắt đầu nôn từ khoảng 5 giờ sáng hôm nay sau khi ngủ dậy thấy cồn cào.
  - tc1_non_so_lan (doctor_asks): Từ sáng tới giờ mình nôn 4 lần rồi ạ.
  - tc1_non_tinh_chat_muc_do (doctor_asks): Không phải bắn mạnh ra xa đâu, chỉ buồn nôn rồi nôn ra một phần thức ăn bữa tối lẫn nước màu vàng nhạt, không thấy máu.
  - tc2_tieu_chay_thoi_gian (doctor_asks): Đi ngoài phân lỏng bắt đầu sau lần nôn đầu tiên khoảng 1 tiếng sáng nay.
  - tc2_tieu_chay_so_lan (doctor_asks): Từ sáng tới giờ mình đi ngoài 5 lần rồi ạ.
  - tc2_tieu_chay_tinh_chat_phan (doctor_asks): Phân lỏng toàn nước màu vàng nhạt, không thấy máu hay nhầy đỏ, mỗi lần ra nhiều.
  - flex_lien_ket (doctor_asks): Cứ cồn cào bụng trên một lúc là buồn nôn rồi nôn ra luôn.
  - flex_xu_tri (doctor_asks): Mình có súc miệng và nhấp từng ngụm nước ấm nhỏ, chưa uống thuốc gì cả.
  - flex_tc_phu (doctor_asks): Mình thấy hơi mệt với khát nước nhẹ thôi.
  - flex_anh_huong (doctor_asks): Mình phải xin nghỉ ca chiều và chưa dám ăn đồ cứng gì từ sáng.
  - flex_dich_te (doctor_asks): Tối qua có đi ăn tiệc buffet hải sản thử mấy món gỏi lạ lần đầu.
  - tiensu_ban_than (doctor_asks): Trước giờ mình chưa bị vậy, cũng không phải uống thuốc trị bệnh gì đều.
  - tiensu_gia_dinh (doctor_asks): Người thân không ai bị tương tự, mấy bạn đi ăn cùng cũng chưa nghe báo gì.

#### 12. `s1_non_b` — Dương Thế Anh (61 tuổi, đã nghỉ hưu) *(ĐÃ NGHỈ HƯU — bắt buộc có nghề trước hưu)*
- **2 triệu chứng chính:** Nôn (`non`) + Đau đầu (`dau_dau`)
- **Xưng hô (bệnh nhân / bác sĩ):** `bác / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Hôm nay bác tới khám vì trong người thấy bất ổn quá."
- **Bẫy cấm của ca:** Hỏi vị trí của nôn; Hỏi nôn kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà bác ở thị xã trung du.
  - b3_nghe_truoc_huu (doctor_asks): Trước khi nghỉ hưu bác làm thợ sửa chữa ô tô hơn 28 năm, thường xuyên tiếp xúc mùi dầu mỡ và hóa chất gara ạ.
  - b4_ly_do (doctor_asks): Bác tới khám vì bị nôn với đau đầu cháu ạ.
  - tc1_non_thoi_gian (doctor_asks): Bắt đầu nôn từ sáng nay lúc khoảng 7 giờ, ngay sau khi ngồi dậy khỏi giường.
  - tc1_non_so_lan (doctor_asks): Từ sáng đến giờ bác nôn 2 lần ạ.
  - tc1_non_tinh_chat_muc_do (doctor_asks): Cả 2 lần đều nôn khá bất ngờ, bắn mạnh ra trước, ra gần toàn bộ cháo sáng lẫn dịch vàng nhạt, không thấy máu.
  - tc2_dau_dau_thoi_gian (doctor_asks): Bắt đầu đau đầu từ chiều tối hôm qua, sáng nay tăng hơn rồi nôn.
  - tc2_dau_dau_vi_tri (doctor_asks): Đau căng đều vùng trán và lan nhẹ lên phía trên đầu, không chỉ đau riêng một bên.
  - tc2_dau_dau_dien_tien_muc_do (doctor_asks): Đau căng tức âm ỉ kéo dài, sáng nay nặng hơn; ngồi tựa lưng yên tĩnh đỡ hơn chút.
  - flex_lien_ket (doctor_asks): Trước lúc nôn bác thấy đầu căng tức, choáng thoáng qua rồi mới nôn.
  - flex_xu_tri (doctor_asks): Bác chỉ ngồi nghỉ yên và nhấp chút nước lọc, chưa tự uống thuốc nào cả.
  - flex_tc_phu (doctor_asks): Bác chỉ thấy hơi mệt với nặng đầu thôi.
  - flex_anh_huong (doctor_asks): Bác chưa ăn lại được gì từ sáng và phải hoãn việc đi thăm họ hàng.
  - flex_dich_te (doctor_asks): Không ăn món gì lạ gần đây; chưa thấy dị ứng với gì; môi trường nhà thoáng mát.
  - tiensu_ban_than (doctor_asks): Trước giờ bác chưa bị kiểu này, cũng không phải uống thuốc gì lâu dài đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Trong gia đình hiện chưa ai có triệu chứng giống bác.

#### 13. `s1_sot_a` — Cao Thị Nhung (36 tuổi, thợ may gia công)
- **2 triệu chứng chính:** Sốt (`sot`) + Ho (`ho`)
- **Xưng hô (bệnh nhân / bác sĩ):** `tôi / bạn`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/bạn ạ. Mấy hôm nay tôi thấy trong người mệt nên đi khám."
- **Bẫy cấm của ca:** Hỏi vị trí của sốt; Hỏi vị trí của ho; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Tôi sống ở một huyện miền núi phía Bắc.
  - b4_ly_do (doctor_asks): Tôi đi khám vì bị sốt với ho ạ.
  - tc1_sot_thoi_gian (doctor_asks): Bắt đầu sốt từ 3 hôm trước, thường tăng cao hơn vào tầm chiều tối.
  - tc1_sot_muc_do_dien_tien (doctor_asks): Sốt cao nhất đo được bằng nhiệt kế là 38,9 độ C, âm ỉ liên tục cả ngày chứ không cắt hẳn.
  - tc1_sot_patient_ask_nong_ret (patient_asks): À nếu mô tả vậy thì tôi giống kiểu sốt nóng ạ: thấy người nóng hâm hấp, hơi vã mồ hôi, không có cơn rét run đắp chăn.
  - tc2_ho_thoi_gian (doctor_asks): Tôi bắt đầu ho trước sốt 1 ngày, hay ho nhiều vào buổi sáng sớm và tối.
  - tc2_ho_muc_do_dien_tien (doctor_asks): Ho từng cơn vừa phải, ngày tầm 3–4 cơn, gặp gió lạnh thì ho hơn.
  - tc2_ho_tinh_chat_dom (doctor_asks): Ho có đờm vàng nhạt ít thôi, không thấy máu, không có mùi hôi hay rỉ sét.
  - flex_lien_ket (doctor_asks): Mấy lúc sốt tăng là đầu cũng hơi ê ẩm theo, ho trước đó một ngày rồi.
  - flex_xu_tri (doctor_asks): Ở nhà tôi có chườm ấm và uống nhiều nước ấm, chưa tự ý mua thuốc gì khác uống.
  - flex_tc_phu (doctor_asks): Tôi hơi mỏi người với ăn không ngon thôi.
  - flex_anh_huong (doctor_asks): Tôi phải nghỉ may 2 hôm nay, ăn ít và mệt nhiều buổi chiều tối.
  - flex_dich_te (doctor_asks): Không ăn đồ lạ gần đây, chưa rõ dị ứng gì; mấy hôm trời miền núi mưa ẩm kéo dài, xung quanh có vài nhà hàng xóm cũng hay cảm nhẹ.
  - tiensu_ban_than (doctor_asks): Trước giờ tôi chưa có bệnh gì phải uống thuốc lâu dài cả.
  - tiensu_gia_dinh (doctor_asks): Người trong nhà hiện chưa ai bị sốt giống tôi.

#### 14. `s1_sot_b` — Lâm Minh Quân (44 tuổi, nông dân trồng rau)
- **2 triệu chứng chính:** Sốt (`sot`) + Đau đầu (`dau_dau`)
- **Xưng hô (bệnh nhân / bác sĩ):** `chú / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Hôm nay chú ghé viện khám vì thấy trong người không khỏe."
- **Bẫy cấm của ca:** Hỏi vị trí của sốt; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà chú ở vùng đồng bằng ven biển.
  - b4_ly_do (doctor_asks): Chú ghé khám vì bị sốt với đau đầu cháu ạ.
  - tc1_sot_thoi_gian (doctor_asks): Bắt đầu sốt 2 ngày nay, hay lên cơn vào gần trưa và chập tối.
  - tc1_sot_muc_do_dien_tien (doctor_asks): Cặp nhiệt kế cao nhất là 38,6 độ C, sốt từng cơn chứ không liên tục cả ngày, giữa các cơn có thấy bớt hơn.
  - tc1_sot_tinh_chat (doctor_asks): Lúc bắt đầu lên cơn thì chú thấy ớn lạnh gai người muốn đắp chăn, một lúc sau mới nóng bừng rồi ra mồ hôi ạ.
  - tc2_dau_dau_thoi_gian (doctor_asks): Đau đầu xuất hiện cùng lúc mỗi khi lên cơn sốt từ 2 ngày nay.
  - tc2_dau_dau_vi_tri (doctor_asks): Đau nhiều nhất ở vùng trán và phía sau hai mắt, không lan xuống gáy.
  - tc2_dau_dau_dien_tien_muc_do (doctor_asks): Đau từng đợt kiểu căng tức nặng vừa phải theo cơn sốt; chườm mát và nằm yên thì dễ chịu hơn.
  - flex_lien_ket (doctor_asks): Cứ gai lạnh một lúc là nóng sốt lên rồi đầu đau tức theo.
  - flex_xu_tri (doctor_asks): Chú có uống nước chanh ấm và nghỉ ngơi, chưa tự mua thuốc ngoài hiệu.
  - flex_tc_phu (doctor_asks): Chú hơi mỏi khớp nhẹ thôi.
  - flex_anh_huong (doctor_asks): Chú không ra đồng làm được 2 hôm nay, ăn uống kém ngon hơn.
  - flex_dich_te (doctor_asks): Vùng ruộng đợt này mưa ngập ẩm ướt nhiều muỗi và côn trùng; chú không ăn đồ lạ và chưa biết dị ứng gì.
  - tiensu_ban_than (doctor_asks): Trước giờ chú khỏe, chưa có bệnh gì phải uống thuốc đều đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Ở nhà vợ con đều khỏe, chưa ai sốt giống chú.

#### 15. `s1_tieu_chay_a` — Mai Ngọc Anh (28 tuổi, giáo viên mầm non)
- **2 triệu chứng chính:** Tiêu chảy (`tieu_chay`) + Đau bụng (`dau_bung`)
- **Xưng hô (bệnh nhân / bác sĩ):** `mình / bạn`
- **Câu mở đầu hiện tại:** "Chào bác sĩ/bạn ạ. Hôm nay mình thấy người mệt lả nên tới khám."
- **Bẫy cấm của ca:** Hỏi vị trí của tiêu chảy; Hỏi tiêu chảy / đi ngoài kéo dài bao lâu; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Mình đang sống ở khu đô thị mới phía Đông.
  - b4_ly_do (doctor_asks): Hôm nay mình đi khám vì bị tiêu chảy với đau bụng ạ.
  - tc1_tieu_chay_thoi_gian (doctor_asks): Bắt đầu đi ngoài phân lỏng từ sáng sớm nay khoảng 6 giờ.
  - tc1_tieu_chay_so_lan (doctor_asks): Từ sáng tới giờ mình đi ngoài khoảng 6 lần rồi ạ.
  - tc1_tieu_chay_tinh_chat_phan (doctor_asks): Phân lỏng toàn nước, màu vàng nhạt, không thấy máu hay nhầy đỏ, mỗi lần ra khá nhiều.
  - tc2_dau_bung_thoi_gian (doctor_asks): Đau bụng bắt đầu từ tối muộn qua trước khi đi ngoài sáng nay.
  - tc2_dau_bung_vi_tri (doctor_asks): Đau nhất vùng quanh rốn, không lan ra lưng hay vai.
  - tc2_dau_bung_dien_tien_muc_do (doctor_asks): Đau quặn từng cơn vừa phải, mỗi lần đi ngoài xong thì dịu bớt; nằm co người nhẹ đỡ hơn.
  - flex_lien_ket (doctor_asks): Trước lúc đi ngoài thì quặn bụng quanh rốn, đi xong lại đỡ hơn chút.
  - flex_xu_tri (doctor_asks): Sáng nay mình có tự mua một loại thuốc không nhớ tên ngoài hiệu thuốc uống và uống thêm nước ấm nhưng vẫn chưa đỡ.
  - flex_tc_phu (doctor_asks): Mình hơi khát nước với mệt nhẹ thôi.
  - flex_anh_huong (doctor_asks): Mình phải xin nghỉ dạy lớp mầm non hôm nay và gần như không ăn được gì.
  - flex_dich_te (doctor_asks): Tối qua mình có ăn thử một món hải sản tái lạ lần đầu ngoài hàng gần nhà.
  - tiensu_ban_than (doctor_asks): Trước giờ mình chưa phải uống thuốc trị bệnh gì lâu dài cả.
  - tiensu_gia_dinh (doctor_asks): Người nhà và đồng nghiệp ở trường không ai bị giống mình hôm nay.

#### 16. `s1_tieu_chay_b` — Chu Văn Thắng (47 tuổi, chủ tiệm tạp hóa)
- **2 triệu chứng chính:** Tiêu chảy (`tieu_chay`) + Sốt (`sot`)
- **Xưng hô (bệnh nhân / bác sĩ):** `chú / cháu`
- **Câu mở đầu hiện tại:** "Chào cháu/bác sĩ. Hôm nay chú đi khám vì mấy hôm nay người mệt quá."
- **Bẫy cấm của ca:** Hỏi vị trí của tiêu chảy; Hỏi tiêu chảy / đi ngoài kéo dài bao lâu; Hỏi vị trí của sốt; Hỏi trách móc / 'vì sao' đầu câu
- **Dữ kiện nền hiện có (phải nhất quán, KHÔNG mâu thuẫn):**
  - b3d_dia_chi (doctor_asks): Nhà chú ở thôn quê vùng đồi trung du.
  - b4_ly_do (doctor_asks): Chú đi khám vì bị tiêu chảy với sốt nhẹ.
  - tc1_tieu_chay_thoi_gian (doctor_asks): Bắt đầu đi ngoài phân lỏng từ 2 hôm trước, hay đi sau bữa sáng và bữa tối.
  - tc1_tieu_chay_so_lan (doctor_asks): Trung bình mỗi ngày chú đi ngoài khoảng 4 lần ạ.
  - tc1_tieu_chay_tinh_chat_phan (doctor_asks): Phân lỏng sệt màu vàng nâu lẫn ít nhầy trắng trong, không thấy máu tươi hay phân đen, vừa phải thôi.
  - tc2_sot_thoi_gian (doctor_asks): Sốt bắt đầu từ tối qua, sau lúc đi ngoài lỏng được 1 ngày.
  - tc2_sot_muc_do_dien_tien (doctor_asks): Cặp nhiệt cao nhất là 38,1 độ C, hâm hấp từng đợt nhẹ.
  - tc2_sot_tinh_chat (doctor_asks): Người nóng nhẹ kiểu sốt nóng, không rét run đắp chăn.
  - flex_lien_ket (doctor_asks): Ăn xong chừng một tiếng là muốn đi ngoài, bụng hơi ậm ạch.
  - flex_xu_tri (doctor_asks): Chú chỉ ăn cháo loãng và uống nước ấm ở nhà, chưa tự mua thuốc nào cả.
  - flex_tc_phu (doctor_asks): Chú hơi chán ăn với mỏi người thôi.
  - flex_anh_huong (doctor_asks): Chú phải đóng cửa tiệm sớm nghỉ ngơi, ăn uống dè dặt hơn nhiều.
  - flex_dich_te (doctor_asks): Trước đó 3 ngày chú có đi lấy hàng xa và ăn quán cơm dọc đường uống nước đá lạ.
  - tiensu_ban_than (doctor_asks): Trước giờ chú chưa bị nặng vậy, cũng không có bệnh gì phải uống thuốc đều đâu cháu.
  - tiensu_gia_dinh (doctor_asks): Trong nhà vợ con đều ăn uống bình thường, không ai bị giống chú.

---

## ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (XUẤT BẰNG MARKDOWN `.md`)

Hãy **xuất trực tiếp bằng Markdown sạch** (KHÔNG dùng JSON) theo đúng mẫu sau cho từng ca. Nếu trả lời dài, chia làm **2 đợt**:
- **Đợt 1:** Ca 1–8 (`s1_dau_bung_a` → `s1_ho_b`)
- **Đợt 2:** Ca 9–16 (`s1_kho_tho_a` → `s1_tieu_chay_b`)

```markdown
## Ca [số]: `[caseId]` — [Họ tên] ([tuổi], [nghề nghiệp])
- **2 triệu chứng chính:** [TC1] + [TC2]
- **Xưng hô:** `[BN / BS]`
- **Nguồn triệu chứng học tham khảo:** [Tên sách / chương / hướng dẫn y khoa]

### Bảng lời thoại chuẩn hóa (chỉ trả đúng 1 ý / dòng, giọng người thường)
| Mã mục con | Câu hỏi mẫu của Bác sĩ | Lời thoại Bệnh nhân (đã gọt gọn) | Ghi chú / [Cần kiểm chứng] |
| --- | --- | --- | --- |
| `b4_ly_do` | Bác đến khám vì vấn đề gì ạ? | ... | Không lộ thời gian/vị trí |
| `tc1_khoi_phat` | ... bắt đầu từ khi nào? | ... [dữ kiện luyện tập] | |
| `tc1_thoi_diem_trong_ngay` | Thường rõ hơn vào lúc nào trong ngày? | ... [dữ kiện luyện tập] | |
| `tc1_co_dinh_hay_khong` | Có cố định hằng ngày không hay thất thường? | ... [dữ kiện luyện tập] | |
| `tc1_...` | ... | ... | |
| `tc2_khoi_phat` | ... | ... | |
| `tc2_...` | ... | ... | |
| `flex_lien_ket` | ... | ... | |
| `flex_dich_te` | ... | ... | Không tự bồi phủ định dị ứng |
| `tiensu_ban_than` | ... | ... | 1 câu ngắn, không lộ TC đợt này |

### Câu hỏi dự phòng dễ gặp cho ca này (tối thiểu 5 câu đời thường)
- "..." → "..."

### Ghi chú rà soát & phần cần kiểm chứng thêm
- [Chỉ ghi nếu dữ kiện nền cũ có điểm mâu thuẫn, thuật ngữ chưa đời thường hoặc thiếu dữ kiện y văn]
```

Cuối cùng của **Đợt 2**, thêm 1 **bảng tổng kết 16 ca** liệt kê rõ ca nào còn mục `[Cần kiểm chứng]` hoặc cần hỏi thêm dữ kiện từ người dùng.
