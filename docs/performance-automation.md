# 公演データの自動更新

## 本番構成

Netlify の `update-performances` が毎時0分に起動し、認証付きで `update-performances-background` を実行する。Eventernote 一覧は日本時間で1日1回更新し、新規公演を Supabase の永続ジョブに登録する。通常公演のセットリスト確認は翌朝7:00 JST以降。終演が翌朝7時を越える場合は、さらに翌朝へ送る。

公開ページは `ssr` 関数で取得時に描画する。`/performances/*`、`/songs/*`、`/stats` とページ遷移用JSONを同じ経路へ送るため、新規レコードの追加に静的ページの再ビルドは不要。実在しないルートの404は維持する。

## 公開条件

- 許可済みメンバーの不変ユーザーIDと一致する投稿のみ取得する。
- 既知の返信元を再利用し、不足分だけまとめて取得する。
- 日付、返信元の公演名・会場、一意のEventernoteイベントが一致することを要求する。
- ①・②だけを別公演の根拠にしない。同一ライブの曲順は一つのセットリストへ連結する。
- 既知のオリジナル曲で構成された明確なテキストは、通常の下書き保存・公開RPCを通して公開する。
- 画像、未知の曲、カバー、曖昧なイベント、分類根拠不足はメンバー投稿受信箱へ保存し、手動確認へ回す。画像を読んだと偽装しない。
- 既存イベント・既存公開記録を自動処理で上書きしない。管理画面の修正と履歴を維持する。

## 重複・再試行・予算

`0019_performance_automation.sql` がジョブ、実行履歴、排他リース、予算予約を管理する。匿名・一般認証ユーザーからは読み書きできない。キャンセル・延期、日程変更、タイムアウトを記録する。取得できない場合は24時間後、次に72時間後へ再試行し、3回で手動確認に送る。

TwitterAPI.io の取得は1回の実行につき検索1ページと不足した返信元のバッチに限定する。検索の続きは永続カーソルで次回へ引き継ぎ、最大3ページで止める。同じリクエストの再課金を防ぎ、全リクエストの予約額を共有台帳に加算してから送信する。タイムアウトなど課金額が不明な場合は予約上限を維持する。予算上限は推定US$0.90。確定請求額とは区別する。

ローカルの収集CLIも `data/performances/provider-budget.json` に従って同じ台帳を使う。Supabase管理APIに接続できない場合はローカル予算へ逃げず、送信前に停止する。

重複したEventernote IDは `event-aliases.json` で根拠付きで管理する。493673は492924と同一の公演であり、新規セットリストの探索対象にしない。

## 運用

本番の専用アカウント、サービスキー、TwitterAPIキー、トリガー用秘密値はNetlify環境変数で管理する。公開バンドルへ埋め込まない。環境変数名は `SUPABASE_SERVICE_ROLE_KEY`、`PERFORMANCE_AUTOMATION_EMAIL`、`PERFORMANCE_AUTOMATION_PASSWORD`、`PERFORMANCE_UPDATE_SECRET`、`TWITTERAPI_IO_API_KEY`。SSRは既存の `PUBLIC_ENV__SUPABASE_URL` と `PUBLIC_ENV__SUPABASE_ANON_KEY` を利用する。

```sh
DO_NOT_TRACK=1 UV_THREADPOOL_SIZE=1 RAYON_NUM_THREADS=1 bun test scripts/performances/automation-core.test.mjs scripts/performances/version.test.mjs --max-concurrency 1
DO_NOT_TRACK=1 node scripts/performances/collect.mjs --usage
DO_NOT_TRACK=1 supabase db query --linked --project-ref defapgrwvxkhuyavytld "select started_at,finished_at,status,result,last_error from public.performance_automation_runs order by started_at desc limit 5" --output json
DO_NOT_TRACK=1 supabase db query --linked --project-ref defapgrwvxkhuyavytld "select external_event_id,due_at,status,attempts,retry_at,last_error from public.performance_automation_jobs order by due_at" --output json
```

コードを変更する場合だけ、容量確認後に通常のビルドと `node scripts/build-netlify.mjs` を実行する。明示的な公開指示がある場合は `python3 scripts/deploy-netlify.py` が既存サイトへ静的ファイル、関数、スケジュールをまとめて公開する。スケジュール付き関数を失うため、従来の静的ZIPだけの公開方法へ戻さない。Git pushは別の操作であり、自動では行わない。

## 確認済みの範囲

2026-11-02: 本番の旧404 URLが200になり、10曲目まで実HTMLに含まれる。静的ファイルが存在しない別名URLでも同じ有効IDの公演を描画できる。実際の毎時スケジュールと手動トリガーの実行履歴が保存され、対象がない実行では追加のTwitterAPIリクエストが発生しない。

画像の自動OCRと外部通知は未実装。新規公演が将来公開されるまで、将来の自動公開が実際に発生したとは主張しない。テキスト解析・一意照合・公開用ペイロードは実際の11月1日の投稿で再生検証し、既存の同一イベントを重複公開しないことを確認している。
