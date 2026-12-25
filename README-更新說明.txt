# 客服按鈕：加大呼吸幅度與柔金光圈

覆蓋 app/service-temple/page.tsx 與 app/service-temple/temple.module.css 後重新部署即可，不需SQL。
本次實際調整為宮廟頁的按鈕樣式，page.tsx 一併附上以維持版本一致。

上下兩個客服按鈕同步更新：
- 放大幅度由102.5%增加至107%，維持約2.4秒緩慢放大縮小。
- 外框改為淡金色，增加柔和金色光圈與漸變陰影。
- 保留深綠底、白字、LINE圖示、按鈕文字及客服連結。
- 停留／聚焦仍會暫停動畫，減少動態設定仍顯示靜態柔金外框。

preview/service-temple-gold-pulse-preview.html 可用瀏覽器直接檢視動畫。
正式建置通過，已核對兩個客服連結、放大比例、金框與減少動態樣式。
部署後網址仍是 https://rsao-virid.vercel.app/service-temple
