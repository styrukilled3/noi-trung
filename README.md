# Nói Trung

Webapp cá nhân luyện nghe nói tiếng Trung, 15 phút mỗi ngày.

## Chạy local
```
python3 -m http.server 8000
```
Mở `http://localhost:8000`.

## Deploy
1. Push toàn bộ file lên nhánh `main`.
2. Settings > Pages > Deploy from a branch > `main` / root.
3. Tab Actions > Generate audio > Run workflow (tạo `mp3`).

## Thêm câu
Sửa `data/sentences.json`, mỗi câu một `id` không trùng; `syllables` là pinyin tách từng âm tiết, khớp từng chữ Hán. Câu mới được học theo thứ tự trong file.

## Logic ôn
- Mỗi câu có bậc 1-6, khoảng ôn 1, 3, 7, 14, 30, 60 ngày.
- Bậc 1-2: nghe, chọn nghĩa, nói theo. Bậc 3+: thấy tiếng Việt, tự nói tiếng Trung.
- Đúng gọn: lên bậc. Đúng nhưng nghe từ 3 lần hoặc nói khớp 60-79%: giữ bậc. Sai: lùi 2 bậc, gặp lại sau 3 thẻ.
- Chỉ lần làm đầu tiên trong buổi tính vào lịch ôn.
