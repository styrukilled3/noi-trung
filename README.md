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
