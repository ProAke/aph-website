# รูป/ไฟล์แนบ: เก็บที่ Google Drive ไม่เก็บใน Git

> **นโยบาย:** repository มีแต่โค้ด + ข้อมูลข้อความ (`catalog.json`, SQL) **ไม่มีไฟล์รูป**
> รูปทั้งหมดอยู่ในโฟลเดอร์ Drive **“APH Website — Assets”** → ดึงลงเซิร์ฟเวอร์เมื่อ deploy → เสิร์ฟจากดิสก์/CDN

---

## 1. ทำไมต้องแยก

| ถ้าเก็บใน Git | ถ้าเก็บใน Drive (แบบที่ทำ) |
| --- | --- |
| repo บวม (รูป 148 ไฟล์ + PDF) ทุก clone ต้องโหลด | repo เบา clone เร็ว |
| ประวัติ Git โตถาวรแม้ลบรูปทิ้ง | แก้/เปลี่ยนรูปได้โดยไม่แตะ history |
| deploy ช้าขึ้นทุกครั้ง | deploy เร็ว, asset sync แยกจังหวะ |
| ชน limit ของ hosting/GitHub | Drive ไม่จำกัดจำนวน (15 GB ฟรี / Workspace มากขึ้น) |

---

## 2. โครงสร้างบน Drive

```
APH Website — Assets/                          ← https://drive.google.com/drive/folders/1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU
├── catalog.json                               ← snapshot ข้อมูล (สำรองไว้อ่าน/กู้)
├── assets-manifest.json                       ← ทะเบียนไฟล์: path, ขนาด, sha256, จำนวนที่ขาด
└── wp-content/
    └── uploads/
        ├── 2026/05/…                          ← รูปชุดแรก (Power, Multipin …)
        └── 2026/08/…                          ← รูปชุดหลัก (XLR, Ethernet, Dante, SP …)
```

**ทำไมต้องเลียนโครงสร้าง `wp-content/uploads/<ปี>/<เดือน>/`** — เพราะ URL เดิมของ WordPress คือ
`/wp-content/uploads/2026/08/SP-4-FS-1.jpg` การวางไฟล์แบบเดียวกันทำให้ **URL ไม่เปลี่ยนแม้แต่ตัวอักษรเดียว**
หลัง cut-over (ทั้ง canonical, Google Images, รูปในอีเมลเก่า และลิงก์ในโบรชัวร์ยังใช้ได้)

---

## 3. คำสั่งที่ใช้ (ในโฟลเดอร์โปรเจกต์)

```bash
npm run assets:plan       # ต้องมีกี่ไฟล์ มีแล้วกี่ไฟล์ ขาดอะไร
npm run assets:fetch      # ดึงไฟล์ที่ขาดจาก URL ต้นทาง (ต้องต่อเน็ต) → APH_ASSETS_DIR
npm run assets:manifest   # เขียน assets-manifest.json (path + bytes + sha256) ให้อัปโหลดขึ้น Drive
npm run assets:verify     # ตรวจว่าครบ + sha256 ตรง (ใช้เป็น gate ก่อน deploy / ใน CI)
npm run assets:drive      # พิมพ์คำสั่ง rclone สำหรับ push/pull Drive
```

ตำแหน่งไฟล์บนเครื่องกำหนดด้วย `APH_ASSETS_DIR` (ค่าเริ่มต้น `/srv/aph/assets` นอกโฟลเดอร์โปรเจกต์)

```bash
APH_ASSETS_DIR=/srv/aph/assets npm run assets:fetch
APH_ASSETS_DIR=/srv/aph/assets npm run assets:verify
```

---

## 4. rclone ↔ Drive (ทางที่แนะนำสำหรับเซิร์ฟเวอร์)

```bash
# ครั้งเดียว: ผูก Drive
rclone config          # n → ชื่อ gdrive → type drive → ทำตามขั้นตอน (ต้องมีเบราว์เซอร์)

# ดึงลงเซิร์ฟเวอร์ (เฉพาะไฟล์ที่ขาด/เปลี่ยน)
rclone sync gdrive:APH-Assets/wp-content/uploads /srv/aph/assets/wp-content/uploads \
  --drive-root-folder-id 1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU \
  --transfers 8 --checkers 16 --fast-list --progress

# อัปโหลดรูปใหม่ขึ้น Drive
rclone copy /srv/aph/assets/wp-content/uploads gdrive:APH-Assets/wp-content/uploads \
  --drive-root-folder-id 1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU --progress
```

> ถ้าไม่สะดวกติดตั้ง rclone บนเซิร์ฟเวอร์: รัน `npm run assets:fetch` บนเครื่องที่มีเน็ต แล้ว `rsync -a`
> โฟลเดอร์ `.assets/` ขึ้นเซิร์ฟเวอร์ (หรือจะให้ hosting ดึงจาก Drive ผ่าน API ในภายหลังก็ได้)

---

## 5. ตอน runtime รูปถูกเสิร์ฟจากไหน

สามชั้น เรียงตามลำดับ:

| ลำดับ | แหล่ง | ใช้เมื่อ |
| --- | --- | --- |
| 1 | **ไฟล์บนดิสก์** `APH_ASSETS_DIR/wp-content/uploads/…` | ปกติ (เร็วที่สุด, nginx เสิร์ฟตรงได้) |
| 2 | `public/` เดิม (ถ้าเคย mirror ไว้) | เครื่องเก่า/ยังไม่ย้าย |
| 3 | proxy ไป WordPress เดิม (`NUXT_LEGACY_ORIGIN`) | ไฟล์ที่ยังไม่ได้ดึงมา |

และถ้าอยากให้รูปมาจาก **CDN/โฮสต์ภายนอก** ตั้งค่าเดียว:

```dotenv
# .env ของแอป
# ว่าง = /wp-content/uploads/... (โดเมนเดียวกัน)  ← ค่าเริ่มต้น
NUXT_PUBLIC_ASSET_BASE=
# หรือ
# NUXT_PUBLIC_ASSET_BASE=https://cdn.aph-ita.co.th
```

`assetUrl()` (`server/utils/assets.ts`) แปลงทุก URL ที่ออกจาก API ให้ชี้ base นั้นโดยคง path เดิมไว้
→ สลับไป CDN ได้โดยไม่ต้องแก้ฐานข้อมูลหรือแก้โค้ดหน้าเว็บ

**nginx (ทางเลือกที่เร็วที่สุด)** — ให้ nginx เสิร์ฟไฟล์ตรง ไม่ผ่าน Node:
```nginx
location /wp-content/uploads/ {
    alias /srv/aph/assets/wp-content/uploads/;
    expires 365d;
    add_header Cache-Control "public, immutable";
    try_files $uri @nuxt;          # ไม่มีไฟล์ → ให้ Nuxt ไป proxy WordPress ต่อ
}
location @nuxt { proxy_pass http://aph_www; }
```

---

## 6. สิ่งที่ **ห้าม** ทำ

- ❌ `git add` ไฟล์รูป/PDF (`.asset/`, `public/images/products/*` ถูก ignore ไว้แล้ว)
- ❌ เอา **ลิงก์แชร์ของ Drive** ไปใส่ใน `<img src>` — Drive ไม่ใช่ CDN (ช้า, มี rate limit, บางเบราว์เซอร์บล็อก, hotlink ไม่ได้)
- ❌ เปลี่ยนชื่อไฟล์/โฟลเดอร์บน Drive โดยไม่อัปเดต `catalog.json` — URL จะกลายเป็น 404
- ❌ ลบไฟล์บน Drive ก่อนยืนยันว่าเซิร์ฟเวอร์มีสำเนา (`npm run assets:verify` ผ่าน)

---

## 7. Checklist เมื่อมีสินค้าใหม่

```bash
npm run sync -- --images          # ดึงข้อมูล + รูปใหม่ → APH_ASSETS_DIR (ไม่เข้า git)
npm run assets:manifest           # อัปเดตทะเบียน
rclone copy /srv/aph/assets/wp-content/uploads gdrive:APH-Assets/wp-content/uploads \
  --drive-root-folder-id 1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU   # ขึ้น Drive
npm run assets:verify             # ต้องผ่านก่อน deploy
```

---

## 8. สถานะปัจจุบัน

| รายการ | สถานะ |
| --- | --- |
| โฟลเดอร์ Drive **“APH Website — Assets”** | ✅ [เปิดโฟลเดอร์](https://drive.google.com/drive/folders/1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU) · id `1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU` |
| โครงสร้าง `wp-content/uploads/2026/{05,08}` | ✅ สร้างแล้ว (05=`1n-IiuMlQRcDEVi6O3pSbrEfydwMR1-wE`, 08=`1r1McgrMXAcVV-nMKQ2z74867cXbilVgn`) |
| `README.md` ในโฟลเดอร์ | ✅ [เปิด](https://docs.google.com/document/d/1dTlEG9IEYKysho5LrGnqqaYtHm3Pq1v6/edit) |
| `catalog.json` (ข้อมูล 207 สินค้า) | ✅ [เปิด](https://drive.google.com/file/d/1LhnEZD9NBExVL7D3a6AS_BCa3SkxqZeu/view) |
| `assets-manifest.json` (ทะเบียนไฟล์) | ✅ [เปิด](https://drive.google.com/file/d/1xLIJeX_qc-_VtjXntHFCQjBgfN-5TClB/view) |
| รูปจริง 148 ไฟล์ (126 ไฟล์ไม่ซ้ำ) | ⏳ **ยังไม่อัปโหลด** — sandbox นี้ต่อเน็ตไม่ถึง `aph-ita.co.th`; รัน `npm run assets:fetch` แล้ว `rclone copy` (หรืออัปโหลดผ่าน Drive UI) |
| โค้ดรองรับ asset ภายนอก (`assetUrl`, route, `APH_ASSETS_DIR`, `NUXT_PUBLIC_ASSET_BASE`) | ✅ ทดสอบแล้ว (เสิร์ฟไฟล์จากดิสก์ 200 · path traversal 404 · URL ถูก rewrite เป็น CDN base) |
