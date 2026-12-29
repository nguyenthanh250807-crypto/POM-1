# CONTEXT — pom1-osce

## Tech stack
- React 19 + TypeScript 5.6 (strict) + Vite 6 + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react`
- Test: Vitest 2.1.9 (`jsdom`, `globals: false`)
- Deploy: GitHub Pages (static client-side, không backend, không API key trong repo)
- Không dùng Three.js, không có MCQ, không có ô chữ (`letterSlots`).

## Cấu trúc cốt lõi
```text
pom1-osce/
├── public/cases/
│   ├── index.json
│   └── templates/station{1,2,3}.template.json
└── src/
    ├── index.css                      # Theme tối (#0b0f17, #0f1623, accent #7DD1FF), mobile-first
    ├── main.tsx
    ├── App.tsx                        # Khung 3 trạm + timer 06:00 + Gợi ý TẮT mặc định + QuizPanelShell
    ├── types/osce.ts                  # Contract dùng chung (OsceCase, PatientFact, RubricConfig, ...)
    ├── hooks/useQuizPanelLayout.ts    # State dock Cạnh/Dưới/Tự do (pom1_osce_panel_layout_v1)
    ├── components/QuizPanelShell.tsx  # Khung kéo thả ngang/dọc, hỗ trợ cảm ứng (touch-none)
    └── utils/
        ├── matching.ts                # normalizeAnswer, splitParentheticalVariants, getAcceptedNormalizedPhrases
        ├── osceStorage.ts             # localStorage, validate JSON OsceCase, xuất/nhập
        └── __tests__/                 # matching.test.ts, osceStorage.test.ts
```

## Quy ước & Ràng buộc đã chốt
- Chỉ gõ tự do (Bác sĩ hỏi / tư vấn; Bệnh nhân trả lời nguyên văn từ dữ kiện `facts`).
- Đồng hồ đếm ngược mặc định `DEFAULT_STATION_DURATION_SEC = 360` (`06:00`).
- `hintsEnabled` mặc định `false` (vẫn có công tắc bật/tắt).
- `latePolicy` mặc định `'deduct'` (có 3 lựa chọn `'deduct' | 'ignore' | 'full'`).
- Quy tắc trung thực y khoa bắt buộc:
  - KHÔNG bịa triệu chứng, tiền sử, điểm trừ hay nội dung **Trạm 3**.
  - Câu hỏi không khớp dữ kiện nào phải trả thông điệp trung lập: `[Chưa có thông tin trong tài liệu ca bệnh]`.
- Trạng thái hiện tại: **Đợt 0 hoàn tất** (UI shell + storage + templates rỗng + `QuizPanelShell`). Chờ ghép Đợt 1 từ Gemini Web.
