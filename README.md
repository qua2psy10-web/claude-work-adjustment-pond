# 調整池設計計算アプリ

雨水調整池（調整池・調節池）の設計計算を行い、FORUM8「調整池・調節池の計算」形式の
設計計算書PDFを出力する Web アプリです。React + TypeScript の SPA として動作し、
サーバー側の処理を持たずブラウザ内で全ての計算・PDF生成を完結します。

## 主な機能

- **基本条件の入力**: 案件名、都道府県、地表区分別の面積、確率年、許容放流量
- **水文計算**: 県が公表する地域別の確率降雨強度式と合理式による計画流出量・必要調節容量の算出
  （降雨継続時間を振って最大貯留量となる時間を探索）
- **県の基準による設計条件**: 流出係数（茨城県 0.85／0.6、千葉県 1.0／0.6 の面積加重平均）、標準確率年、堆砂量、
  余水吐、余裕高・法面勾配の判定。原典を確認できていない項目は「未確認」と表示（出典は `src/standards/general.ts` に記載）
- **構造設計**: 池形状（矩形／台形）から実容量を計算し、必要貯留量との比較判定
- **放流施設計算**: オリフィス・越流堰の放流量計算と許容放流量との比較判定
- **平面図・断面図**: 池形状の図面プレビュー
- **設計計算書PDF出力**: FORUM8形式（表紙・目次・章立て・罫線表・計算過程の逐次表示・
  ハイドログラフ／貯留量曲線グラフ・断面図・総括表）に準拠したPDFレポートをダウンロード
- **林地開発許可基準（森林法）**: 適用基準の切り替えにより、茨城県・千葉県の審査基準に沿って計算
  - 開発前・中・後の地表状態別面積からの平均流出係数、開発前ピーク流量・下流流下能力・協議値による許容放流量
  - 30年（協議により50年）確率の簡便式による洪水調節容量、堆砂量、200年確率の余水吐、天端高の判定
- **降雨強度式**: 茨城県2地域・千葉県7地区（出典は `src/standards/rainfall.ts` に記載）
- **対応都道府県基準**: 茨城県、千葉県（`src/standards/` に基準データを追加することで拡張可能）

## 技術構成

- [Vite](https://vitejs.dev/) + React + TypeScript
- [Tailwind CSS](https://tailwindcss.com/) によるUIスタイリング
- [@react-pdf/renderer](https://react-pdf.org/) によるPDF生成（Noto Sans JPフォント同梱）
- [Vitest](https://vitest.dev/) + Testing Library によるユニットテスト
- GitHub Actions による GitHub Pages への自動デプロイ

## セットアップ

```bash
npm install
```

## 開発

```bash
npm run dev
```

## ビルド

```bash
npm run build
```

`tsc -b` で型チェック後、`vite build` で `dist/` に静的ファイルを出力します。

## テスト

```bash
npm run test
```

## Lint

```bash
npm run lint
```

## ディレクトリ構成

```
src/
  calc/            水文・構造・放流の計算ロジック（+ ユニットテスト）
  standards/       都道府県別の設計基準データ（降雨強度式・流出係数・堆砂量など）
  components/
    forms/         各入力フォーム
    drawings/      平面図・断面図の描画
    report/        PDFダウンロードUI
  pdf/             PDF報告書のレイアウト・グラフ描画（@react-pdf/renderer）
  types.ts         アプリ全体で使う型定義
```

## デプロイ

`main` ブランチへの push をトリガーに GitHub Actions（`.github/workflows/`）が
ビルドを行い、GitHub Pages へ自動反映します。
