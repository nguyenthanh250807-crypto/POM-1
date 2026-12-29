# CONTEXT — pom1-osce

## Tech stack
- React 19 + TypeScript 5.6 (strict, `isolatedModules: true`) + Vite 6 + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react`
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
    ├── index.css                             # Theme tối (#0b0f17, #0f1623, accent #7DD1FF), mobile-first
    ├── main.tsx
    ├── App.tsx                               # Ứng dụng đầy đủ: 3 trạm, thư viện ca, Roleplay, QuizPanelShell, Modals
    ├── types/osce.ts                         # Schema 2 chiều BS -> BN & BN hỏi lại -> BS, RubricConfig, SessionTurn
    ├── hooks/useQuizPanelLayout.ts           # State dock Cạnh/Dưới/Tự do (pom1_osce_panel_layout_v1)
    ├── components/
    │   ├── QuizPanelShell.tsx                # Khung kéo thả ngang/dọc, hỗ trợ cảm ứng (touch-none)
    │   ├── RoleplayWorkspace.tsx             # Chat 2 chiều chỉ gõ + timer 06:00 + banner khi BN hỏi lại
    │   ├── StationChecklistPanel.tsx         # Bảng kiểm & độ chính xác thứ tự (ẩn bước khi Gợi ý TẮT)
    │   ├── CaseBuilderModal.tsx              # Tạo/sửa ca + bộ lọc nhiều đáp án + chọn hướng BS->BN / BN->BS
    │   └── TranscriptReviewModal.tsx         # Báo cáo sau trạm + xuất Markdown/JSON + copy prompt Gemini Web
    └── utils/
        ├── matching.ts                       # normalizeAnswer, splitParentheticalVariants, getAcceptedNormalizedPhrases
        ├── osceStorage.ts                    # localStorage, validate JSON OsceCase, lưu phiên, xuất/nhập
        ├── answerIdeaMatcher.ts              # Tách mệnh đề, khớp đa ý (AND/OR/fuzzy), filterAndMergeIdeas
        ├── rubricScorer.ts                   # Chấm on_time/skipped/late_recovered/out_of_order/duplicate + sequenceAccuracy
        ├── caseEngine.ts                     # Điều phối 2 chiều BS <-> BN, evaluatePatientTriggers, exportTranscriptMarkdown
        ├── casePromptBuilder.ts              # buildRoleplayPrompt, buildReviewPrompt (khóa cứng chống bịa)
        └── __tests__/                        # Unit tests (Vitest)
```

## Quy ước & Ràng buộc đã chốt
- Chỉ gõ tự do (không có MCQ, không có ô chữ).
- Đồng hồ đếm ngược mặc định `DEFAULT_STATION_DURATION_SEC = 360` (`06:00`).
- `hintsEnabled` mặc định `false` (vẫn có công tắc bật/tắt).
- `latePolicy` mặc định `'deduct'` (có 3 lựa chọn `'deduct' | 'ignore' | 'full'`).
- Hỗ trợ giao tiếp **2 chiều theo bảng kiểm**: `direction: 'doctor_asks'` (BS hỏi) và `direction: 'patient_asks'` (BN tự động kích hoạt hỏi lại khi BS đạt mốc bảng kiểm, chấm câu trả lời của BS; nếu BS bỏ qua -> `skipped`, trả lời bù -> `late_recovered` theo `deduct / ignore / full`).
- Quy tắc trung thực y khoa bắt buộc: KHÔNG bịa triệu chứng, tiền sử, điểm trừ hay nội dung **Trạm 3**.
- Trạng thái hiện tại: **Toàn bộ UI + Engine 2 chiều + Bộ lọc đa đáp án + Báo cáo sau trạm hoàn tất**, sẵn sàng nạp bảng kiểm gốc POM 1 & push GitHub.
