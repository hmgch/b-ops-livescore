# 試合結果・速報

公開中のGoogleスプレッドシートCSVを読み込み、個人戦・団体戦のスコアを表示する静的サイトです。GitHub Pagesとブラウザーの`fetch`だけを使用し、GASや閲覧者のGoogleログインは必要ありません。

トップページ: https://hmgch.github.io/b-ops-livescore/

## 大会一覧の表示設定

サイトのルートURLには、大会ページへのリンク一覧を表示します。表示する大会は[`config.js`](./config.js)の`LIVESCORE_PORTAL_CONFIG.tournaments`で設定します。

```js
{
  id: "test-indiv",
  name: "個人戦テスト大会",
  visible: true,
}
```

- `id`: `tournaments/<id>/`のフォルダー名
- `name`: 一覧に表示する大会名
- `visible`: `true`で一覧に表示、`false`でリンクを非表示

リンクの表示設定は認証・アクセス制御ではありません。`visible: false`でも大会ページのURLを直接知っている人は閲覧できます。大会ページ自体を公開したくない場合は、一覧設定ではなく公開方法を変更してください。

## 大会ごとのCSV設定

各大会の試合データは個別のGoogleスプレッドシートCSVで管理します。スプレッドシートで **ファイル > 共有 > ウェブに公開** を選び、対象シートをCSV形式で公開した後、発行されたURLをその大会フォルダー内の`config.js`の`csvUrl`に設定してください。設定ファイルと公開CSVは誰でも閲覧できます。パスワードや非公開のスプレッドシートURLは記載しないでください。

## 管理台帳による大会の公開制御

大会ページの`config.js`には、管理台帳の`tournamentId`と公開されたGASの`managementApiUrl`を設定します。ページ読み込み時と自動更新時にGASの`getIsActive`を確認し、`isActive`が`false`の場合は試合データを取得せず「この大会は現在公開されていません。」と表示します。公開状態を確認できない場合もスコアは表示せず、確認エラーを表示します。`tournamentId`はURL用の大会IDとは別の場合があるため、管理台帳の値をそのまま設定してください。

CSVの1行目には列名を設定してください。共通列は`matchId`、`teamMatchId`、`matchNumber`、`date`、`category`、`round`、`court`、`homePlayer`、`awayPlayer`、`homeScore1`〜`homeScore3`、`awayScore1`〜`awayScore3`です。団体戦ではさらに`homeTeam`、`awayTeam`、`tieOrder`を使用します。`homeClub`、`awayClub`は個人戦の所属表示用の任意列です。個人戦では`teamMatchId`を空欄にします。終了判定は個人戦・団体戦ともスコアのカウントで行い、`status`列は使用しません。団体戦では同じチーム対戦の各行に共通の`teamMatchId`と`matchNumber`を設定してください。団体戦の`matchNumber`は選手間の各対戦ではなく、チーム同士の対戦に対して1つの番号を付け、全対戦のスコアを入力します。団体戦では`homeClub`、`awayClub`、`status`列は不要です。

## 大会ごとにサイトを分ける

同じリポジトリ内で大会ごとに異なるURLとCSVを使えます。大会を追加するたびに、次のファイルを作成します。

1. `tournaments` の下にURL用のID（半角英数字とハイフンを推奨）でフォルダーを作成します。例: `tournaments/2026-summer-cup/`
2. [`tournaments/index.template.html`](./tournaments/index.template.html)をそのフォルダーの`index.html`としてコピーします。
3. [`tournaments/config.template.js`](./tournaments/config.template.js)を同じフォルダーの`config.js`としてコピーし、`tournamentName`、`venue`、`csvUrl`、管理台帳の`tournamentId`を設定します。`tournamentPeriod`は任意で、空欄の場合はCSVの`date`列から自動表示します。
4. 変更を`main`／`master`にpushします。Actionsのデプロイ完了後、`https://<ユーザー名>.github.io/<リポジトリ名>/tournaments/2026-summer-cup/`で公開されます。

大会ページは共通の[`app.js`](./app.js)を読み込むため、表示機能の更新は各大会ページに反映されます。大会データ、大会名、会場、期間はそれぞれのフォルダーの`config.js`で独立して管理します。大会期間を省略すると、CSVの`date`列から自動表示します。試合一覧上部の日程ドロップダウンと種目フィルターは併用できます。ルートの[`index.html`](./index.html)は大会一覧ページとして使用し、ルートの[`config.js`](./config.js)でリンク表示を管理します。

大会別の`config.js`も公開されるため、パスワードや非公開のスプレッドシートURLは記載しないでください。`csvUrl`には「ウェブに公開」したCSV URLを設定してください。

テスト用として、[個人戦テスト大会](./tournaments/test-indiv/)（`test-indiv`）と[団体戦テスト大会](./tournaments/test-team/)（`test-team`）、クライアントとの結合テスト用として[個人戦結合テスト](./tournaments/ct-indiv/)（`ct-indiv`）と[団体戦結合テスト](./tournaments/ct-team/)（`ct-team`）を用意しています。初期設定ではすべて大会一覧に表示されます。結合テストページは各大会フォルダーの`config.js`に設定した公開CSVを読み込みます。表示・非表示はルートの`config.js`にある該当大会の`visible`で切り替えられます。

## GitHub Pagesの有効化

1. リポジトリの **Settings > Pages** を開きます。
2. **Build and deployment** のSourceに **GitHub Actions** を選びます。
3. `main`／`master`へのpush、またはActionsタブからの手動実行でデプロイします。

デプロイ後のトップページURLはActionsの **Deploy to GitHub Pages** ワークフローの実行結果に表示されます。大会別ページのURLはトップページURLの末尾に`/tournaments/<大会ID>/`を追加したものです。変更をpushするたびに自動で再デプロイされます。

## 表示と更新

- ページ表示時にCSVを読み込みます。最終更新日時の下にあるドロップダウンで自動更新をオフ、または1分・5分・10分・15分・30分・1時間に設定できます。初期値はオフです。間隔を選び直すと、選択した間隔での自動更新に切り替わります。スマートフォンでブラウザをバックグラウンドにした場合は節電機能により更新タイマーが止まることがあります。再表示時に即時更新し、以降も選択した間隔で更新します。CSV取得は最大15秒でタイムアウトし、取得失敗時は接続待機状態を表示します。
- 種目のドロップダウンは単一選択で、「すべて」またはCSVに含まれる種目を選んで試合を絞り込めます。
- 大会スケジュールの日程ドロップダウンは、初期状態では一番古い日程を選択します。
- 「終了済みも表示」は初期状態ではオフです。個人戦はどちらかのゲームカウントが2、団体戦はどちらかのセットカウントが2に達すると終了扱いで非表示にします。チェックを入れると終了した試合も表示します。日程・種目フィルターと併用できます。
- 団体戦はチーム単位の勝数を表示します。チーム名のスコアカードをタップすると、各対戦のスコアが滑らかなアニメーションで開閉します。OSの視差・動きを減らす設定が有効な場合は、アニメーションを抑制します。
- 個人戦・団体戦とも、スコアカードにステータスは表示しません。ヘッダーのコート番号は右寄せで表示します。
- 団体戦の親カードのヘッダーは個人戦カードと同じ形式で、種目・試合番号、ラウンド、コートを表示します。ラウンドとコートはバッジに加えてツールチップでも確認できます。試合番号はチーム同士の対戦につき1つとし、同じ`teamMatchId`の各行に同じ番号を設定します。団体戦は全対戦にスコアが入力されていることを前提とします。
- 試合データはHTMLとして解釈せずテキスト表示します。
- 公開CSV URLが未設定、または取得に失敗した場合はページ上に状態を表示します。

## テスト

Python 3があれば、追加パッケージなしで標準ライブラリの`unittest`を実行できます。

```sh
python3 -m unittest discover -s tests -v
```

このテストは大会ページのフィルター設置、サンプルCSVの形式と団体戦番号、ポイント表示の折り返し防止を確認します。
