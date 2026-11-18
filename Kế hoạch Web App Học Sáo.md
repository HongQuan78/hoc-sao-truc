# Kế hoạch Web App Học Sáo

Nov 10, 2026 · @Hong Quan

## Tổng quan & mục tiêu

Ứng dụng web giúp người học sáo tự luyện tập: nghe tiếng sáo qua micro, cho biết thổi đúng nốt chưa và lệch bao nhiêu cent, đồng thời hiển thị bản nhạc nhập từ file MIDI hoặc MusicXML với con trỏ tự chạy theo nhịp. Bên dưới mỗi nốt trên khuông có tên nốt (Đô, Rê, Mi… hoặc C, D, E…) để người mới chưa đọc được khuông nhạc vẫn chơi theo được.

Mục tiêu của bản đầu tiên (MVP):

- Đo cao độ thời gian thực với độ chính xác ±5 cent trong dải âm của sáo, độ trễ hiển thị dưới 100 ms.
- Nhập file MusicXML (.musicxml, .mxl) và MIDI (.mid) thành sheet nhạc hiển thị trên trình duyệt.
- Phát bản nhạc với con trỏ chạy theo, chỉnh được tốc độ và lặp lại một đoạn.
- Chấm điểm một lượt tập: tỉ lệ nốt đúng, độ chuẩn âm trung bình, độ đúng nhịp.
- Toàn bộ xử lý âm thanh diễn ra trên máy người dùng, không gửi bản ghi âm lên server.

## Đối tượng người dùng

Người dùng chính là người mới học sáo, tự tập ở nhà, chưa có thầy kèm thường xuyên và chưa đọc thạo khuông nhạc.

| Nhóm | Nhu cầu chính | Tính năng phục vụ |
| --- | --- | --- |
| Người mới bắt đầu | Biết mình thổi đúng nốt chưa; làm quen khuông nhạc | Máy đo nốt, tên nốt dưới khuông, chế độ chờ nốt đúng |
| Người đã chơi được bài | Tập bài mới, sửa chỗ phô, giữ nhịp | Import MIDI/MusicXML, phát theo tốc độ chậm, lặp đoạn, chấm điểm |
| Giáo viên | Giao bài cho học viên, xem tiến bộ | Thư viện bài, lịch sử luyện tập (giai đoạn sau) |

## Tính năng chính

Bốn khối tính năng: máy đo nốt, nhập bản nhạc, sheet nhạc tự chạy và chế độ luyện tập có chấm điểm.

### 1. Máy đo nốt và chuẩn âm (Tuner)

- Thu âm qua micro, hiển thị liên tục: tên nốt gần nhất, quãng tám (ví dụ A5), tần số (Hz) và độ lệch so với nốt chuẩn tính bằng cent.
- Kim đo hoặc thanh màu: xanh khi lệch trong ±10 cent, vàng ±10–25 cent, đỏ khi lệch hơn 25 cent.
- Tần số chuẩn A4 chỉnh được (mặc định 440 Hz, cho chọn 438–445 Hz) vì mỗi cây sáo được chế tác theo một chuẩn khác nhau.
- Chọn loại sáo và tông (ví dụ sáo trúc tông Đô, tông Rê, sáo Tây, recorder) để giới hạn dải tần cần nghe và đổi cách gọi tên nốt cho phù hợp.
- Biểu đồ cao độ theo thời gian trong vài giây gần nhất, giúp thấy hơi có ổn định không khi giữ một nốt dài.
- Chỉ báo âm lượng và ngưỡng lọc tiếng ồn: dưới ngưỡng thì không hiển thị nốt.

### 2. Nhập bản nhạc

- MusicXML (.musicxml, .xml, .mxl nén): đọc trực tiếp, giữ nguyên ô nhịp, hóa biểu, cách viết nốt.
- MIDI (.mid): chỉ chứa nốt và thời gian, không có thông tin ký âm, nên cần bước chuyển đổi: chọn track, lượng tử hóa trường độ (về móc đơn, móc kép…), đoán hóa biểu, chia ô nhịp, rồi sinh ra MusicXML nội bộ.
- Với file MIDI nhiều track: cho người dùng chọn track giai điệu để tập.
- Kiểm tra dải âm: đánh dấu những nốt nằm ngoài tầm của loại sáo đã chọn và gợi ý dịch giọng (transpose) lên/xuống.
- Lưu bài đã nhập vào thư viện cá nhân (trên máy, IndexedDB).

### 3. Sheet nhạc và phát tự động

- Hiển thị khuông nhạc đầy đủ: khóa Sol, hóa biểu, số chỉ nhịp, ô nhịp.
- Dưới mỗi nốt hiển thị tên nốt. Tùy chọn kiểu tên: Đô Rê Mi (solfège), C D E (ký âm chữ cái), có hoặc không có số quãng tám, có hoặc không có dấu thăng/giáng. Có thể tắt khi người học đã quen.
- Nút Play/Pause/Stop, con trỏ chạy theo nốt đang phát và tự cuộn trang.
- Chỉnh tốc độ 25–150% mà không đổi cao độ; máy đếm nhịp (metronome) và đếm vào 1 ô nhịp trước khi bắt đầu.
- Chọn đoạn A–B để lặp lại; bấm vào một nốt để nhảy con trỏ tới đó.
- Âm thanh phát lại dùng tiếng sáo mẫu (sample) để người học nghe đúng màu âm cần đạt.

### 4. Chế độ luyện tập và chấm điểm

- Chế độ chờ: con trỏ đứng ở nốt hiện tại cho tới khi người học thổi đúng nốt đó (lệch dưới 50 cent), rồi mới sang nốt kế tiếp. Phù hợp người mới.
- Chế độ theo nhịp: bản nhạc chạy theo tốc độ đã chọn, hệ thống so tiếng sáo với nốt mong đợi tại mỗi thời điểm.
- Tô màu từng nốt sau khi chơi: xanh (đúng, chuẩn âm), vàng (đúng nốt nhưng phô), đỏ (sai nốt hoặc bỏ sót).
- Bảng kết quả sau mỗi lượt: % nốt đúng, độ lệch trung bình (cent), % nốt vào đúng nhịp, các ô nhịp hay sai nhất.
- Lưu lịch sử luyện tập theo từng bài để xem tiến bộ.

## Luồng người dùng chính

Luồng tập một bài mới, từ lúc mở app tới khi xem kết quả:

1. Lần đầu mở app: chọn loại sáo và tông, cho phép truy cập micro, kiểm tra nhanh bằng cách thổi một nốt bất kỳ.
2. Tùy chọn hiệu chỉnh: thổi nốt thấp nhất của sáo để app gợi ý tần số chuẩn A4 phù hợp với cây sáo.
3. Nhập bài: kéo thả file MusicXML hoặc MIDI.
   1. Nếu là MIDI: chọn track giai điệu, xem trước kết quả lượng tử hóa, chỉnh số chỉ nhịp nếu đoán sai.
   2. Nếu có nốt ngoài tầm sáo: chọn dịch giọng hoặc giữ nguyên.
4. Xem sheet nhạc có tên nốt bên dưới, bấm Play để nghe mẫu.
5. Chọn chế độ tập (chờ nốt đúng hoặc theo nhịp), tốc độ và đoạn cần tập.
6. Thổi theo con trỏ; nốt được tô màu ngay khi chơi.
7. Xem bảng kết quả, bấm vào ô nhịp sai nhiều để tập lại riêng đoạn đó.

Ngoài luồng này, người dùng có thể mở thẳng màn hình Tuner để luyện giữ hơi và chỉnh nốt mà không cần bản nhạc.

## Kiến trúc kỹ thuật và công nghệ đề xuất

MVP là ứng dụng chạy hoàn toàn trên trình duyệt (frontend-only, PWA); chỉ cần backend khi thêm tài khoản và đồng bộ ở giai đoạn 3.

&#91;embedded content: kiến trúc ứng dụng · 2 luồng xử lý\]

Luồng âm thanh đưa cao độ đo được vào bộ chấm điểm; luồng bản nhạc cung cấp nốt mong đợi, và kết quả được tô ngược lên sheet.

| Thành phần | Công nghệ đề xuất | Lý do chọn |
| --- | --- | --- |
| Giao diện | React + TypeScript + Vite, Zustand cho state | Phổ biến, dễ tìm người làm cùng |
| Thu âm, nhận diện cao độ | Web Audio API, AudioWorklet, thư viện pitchy (MPM) | Chạy trên luồng âm thanh riêng, không làm giật giao diện |
| Hiển thị sheet | OpenSheetMusicDisplay (dựa trên VexFlow) | Đọc MusicXML trực tiếp, có sẵn con trỏ; tên nốt chèn vào MusicXML dưới dạng lời ca (lyric) trước khi vẽ là cách nhanh nhất để hiện dưới khuông |
| Đọc MIDI | @tonejs/midi | Đọc track, nốt, tempo; phần lượng tử hóa và chia ô nhịp tự viết |
| Phát nhạc | Tone.js + bộ sample tiếng sáo | Lập lịch phát chính xác, đổi tốc độ, metronome |
| Lưu trữ | IndexedDB (qua Dexie) | Dùng được ngoại tuyến, không cần server |
| Chuyển MIDI chất lượng cao (tùy chọn) | Dịch vụ Python với music21 | Lượng tử hóa và đoán hóa biểu tốt hơn bản tự viết |
| Backend (giai đoạn 3) | Supabase (Auth + Postgres) hoặc API Node.js | Tài khoản, đồng bộ thư viện và lịch sử tập |

## Thuật toán nhận diện cao độ và chấm điểm

Đề xuất dùng thuật toán McLeod Pitch Method (MPM) hoặc YIN chạy trong AudioWorklet; tiếng sáo gần như sóng sin nên hai thuật toán này cho kết quả ổn định mà không cần mô hình AI nặng.

### Chuỗi xử lý âm thanh

1. Lấy micro bằng getUserMedia, tắt echoCancellation, noiseSuppression và autoGainControl vì các bộ lọc này làm méo cao độ.
2. AudioWorklet gom khung 2048 mẫu (khoảng 43 ms ở 48 kHz), bước nhảy 512 mẫu, tức khoảng 90 lần đo mỗi giây.
3. Cổng âm lượng: tính RMS, bỏ qua khung dưới ngưỡng (người dùng chỉnh được).
4. Tính tần số cơ bản bằng MPM/YIN, chỉ nhận kết quả có độ rõ (clarity) trên 0,9 và nằm trong dải tần của loại sáo đã chọn.
5. Lọc trung vị qua 3–5 khung liên tiếp để khử nhảy số và lỗi quãng tám nhất thời.
6. Đổi tần số ra số nốt và độ lệch cent theo công thức bên dưới.

```latex
n = 69 + 12 \log_2\left(\frac{f}{f_{A4}}\right), \qquad \text{cent} = 100\,\bigl(n - \operatorname{round}(n)\bigr)
```

Với f là tần số đo được, f(A4) là tần số chuẩn (mặc định 440 Hz), n là số nốt theo chuẩn MIDI (69 = A4).

### Quy tắc chấm điểm mỗi nốt

| Tiêu chí | Cách tính | Ngưỡng đề xuất |
| --- | --- | --- |
| Đúng nốt | Trung vị cao độ trong thời gian nốt so với nốt trên sheet | Lệch dưới 50 cent |
| Chuẩn âm | Độ lệch trung bình khi đã đúng nốt | Tốt: ±10 cent; chấp nhận: ±25 cent |
| Đúng nhịp | Thời điểm bắt đầu nốt (onset) so với nhịp mong đợi | Lệch dưới 100 ms (nới theo tốc độ) |
| Giữ đủ trường độ | Tỉ lệ thời gian có cao độ đúng trên trường độ nốt | Trên 70% |

### Các điểm cần xử lý

- Lỗi quãng tám: sáo dễ bật lên quãng tám khi thổi mạnh; trong chế độ luyện tập, nếu đúng tên nốt nhưng sai quãng tám thì báo riêng thay vì tính là sai nốt hoàn toàn.
- Độ trễ: đo độ trễ vào/ra của AudioContext (baseLatency, outputLatency) và bù khi so nhịp; thêm bước hiệu chỉnh độ trễ bằng cách gõ theo metronome.
- Tiếng phát lại lọt vào micro: khuyến nghị đeo tai nghe ở chế độ theo nhịp, hoặc chỉ phát metronome mà tắt giai điệu mẫu.

## Mô hình dữ liệu

MVP lưu mọi thứ trong IndexedDB trên máy; khi thêm tài khoản ở giai đoạn sau, cùng các bảng này được đồng bộ lên server.

| Bảng | Trường chính | Ghi chú |
| --- | --- | --- |
| InstrumentProfile | id, loại sáo, tông, f(A4), dải nốt thấp–cao, kiểu tên nốt | Mỗi người có thể có nhiều cây sáo |
| Score | id, tiêu đề, nguồn (midi/musicxml), musicXml (chuỗi chuẩn hóa), tempo gốc, số chỉ nhịp, hóa biểu, transpose, ngày nhập | MIDI cũng được lưu ở dạng MusicXML sau chuyển đổi |
| ExpectedNote | scoreId, chỉ số, số nốt MIDI, thời điểm bắt đầu (phách), trường độ (phách), ô nhịp | Sinh ra từ Score, dùng để chấm điểm |
| PracticeSession | id, scoreId, profileId, ngày giờ, chế độ, tốc độ %, đoạn A–B, % đúng nốt, cent trung bình, % đúng nhịp | Một lượt tập |
| NoteResult | sessionId, chỉ số nốt, cao độ đo được, độ lệch cent, lệch onset (ms), trạng thái (đúng/phô/sai/bỏ sót) | Để tô màu sheet và tìm ô nhịp hay sai |

## Yêu cầu phi chức năng

| Hạng mục | Yêu cầu |
| --- | --- |
| Hiệu năng | Độ trễ từ lúc thổi tới lúc hiển thị nốt dưới 100 ms; giao diện giữ 60 khung hình/giây khi con trỏ chạy |
| Độ chính xác | Sai số đo cao độ dưới ±5 cent với tiếng sáo trong phòng yên tĩnh |
| Trình duyệt | Chrome, Edge, Firefox bản mới; Safari 16+ trên macOS và iOS; giao diện dùng được trên máy tính bảng và điện thoại |
| Bảo mật & riêng tư | Bắt buộc HTTPS (để dùng micro); âm thanh xử lý trên máy, không ghi âm, không upload |
| Ngoại tuyến | Đóng gói PWA, tập được khi không có mạng với các bài đã lưu |
| Giới hạn file | File import tối đa 5 MB; báo lỗi rõ ràng khi file hỏng hoặc không có track giai điệu |
| Ngôn ngữ | Tiếng Việt mặc định, có tiếng Anh |
| Khả năng tiếp cận | Màu đúng/sai luôn đi kèm biểu tượng hoặc chữ, không chỉ dựa vào màu |

## Lộ trình phát triển

Làm máy đo nốt trước vì đây là phần rủi ro kỹ thuật cao nhất; MVP (MusicXML, sheet có tên nốt, phát tự chạy, chế độ chờ) xong sau khoảng 8 tuần.

&#91;embedded content: lộ trình · 4 giai đoạn, 3 cổng kiểm tra\]

Mỗi cổng là điều kiện để sang giai đoạn sau; thời gian là ước tính ban đầu và nên chỉnh lại sau giai đoạn 0.

## Rủi ro và câu hỏi mở

Rủi ro lớn nhất là chất lượng sheet sinh ra từ MIDI; nên ưu tiên MusicXML trong MVP và coi MIDI là tính năng thử nghiệm.

| Rủi ro | Ảnh hưởng | Cách giảm |
| --- | --- | --- |
| MIDI không có thông tin ký âm, lượng tử hóa sai tạo ra sheet khó đọc | Người mới đọc sai nhịp | Màn hình xem trước và chỉnh lưới lượng tử; cảnh báo khi MIDI được thu từ người chơi thật (không thẳng lưới) |
| Phòng ồn, micro điện thoại kém | Nhận sai nốt, chấm điểm sai | Cổng âm lượng, ngưỡng độ rõ, bước kiểm tra micro khi bắt đầu |
| Safari/iOS xử lý âm thanh khác các trình duyệt khác | Độ trễ cao hoặc không bật được micro | Kiểm thử sớm trên iPhone/iPad; AudioContext chỉ khởi động sau thao tác chạm của người dùng |
| Lỗi quãng tám khi thổi mạnh | Báo sai nốt | Lọc trung vị, giới hạn dải tần, đối chiếu nốt mong đợi |
| Nhầm lẫn cách gọi tên nốt với sáo trúc (tông Đô, tông Rê… và tên theo bấm lỗ) | Người học bấm sai | Câu hỏi mở bên dưới |

Câu hỏi cần chốt trước khi làm:

- [x] Đối tượng chính là sáo trúc Việt Nam, sáo Tây (flute) hay recorder, hay hỗ trợ cả ba?
  - **Đã chốt (10/11/2026):** Chỉ sáo trúc. Bảng thế bấm sẽ do Hong Quan cung cấp sau; giao diện mẫu đang dùng thế bấm tạm, cần thay khi có bảng chuẩn.
- [x] Với sáo trúc, tên nốt dưới khuông hiển thị theo cao độ thật (Đô Rê Mi) hay theo thế bấm của từng tông sáo? Có cần thêm hình thế bấm lỗ cạnh tên nốt không?
  - **Đã chốt (10/11/2026):** Mặc định hiển thị theo cao độ thật (Đô, Rê, Mi, Fa…). Tên theo thế bấm là tùy chọn; hình thế bấm lỗ hiển thị kèm (bật/tắt được), dùng bảng thế bấm sẽ được cung cấp.
- [x] MVP có cần tài khoản và đồng bộ không, hay chỉ lưu trên máy?
  - **Đã chốt (10/11/2026):** Bản đầu tiên không có tài khoản. Mọi dữ liệu (bài nhạc, hồ sơ sáo, lịch sử tập) lưu trên trình duyệt bằng IndexedDB; không cần backend.
- [ ] Có cung cấp sẵn thư viện bài tập (bài không vướng bản quyền) hay chỉ cho người dùng tự nhập?
- [x] Ưu tiên máy tính hay điện thoại cho bản đầu tiên?
  - **Đã chốt (10/11/2026):** Ưu tiên giao diện web trên máy tính trước, màu chủ đạo xanh dương nhạt; vẫn co giãn được trên điện thoại.
