import csv
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCORE_COLUMNS = (
    "homeScore1",
    "homeScore2",
    "homeScore3",
    "awayScore1",
    "awayScore2",
    "awayScore3",
)


class TournamentDataTests(unittest.TestCase):
    def read_csv(self, path):
        with path.open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            rows = list(reader)
        self.assertTrue(reader.fieldnames)
        self.assertEqual(len(reader.fieldnames), len(set(reader.fieldnames)))
        self.assertTrue(rows)
        return reader.fieldnames, rows

    def test_tournament_pages_have_config_and_filter(self):
        pages = (
            ROOT / "tournaments" / "index.template.html",
            ROOT / "tournaments" / "test-indiv" / "index.html",
            ROOT / "tournaments" / "test-team" / "index.html",
            ROOT / "tournaments" / "ct-indiv" / "index.html",
            ROOT / "tournaments" / "ct-team" / "index.html",
            ROOT / "tournaments" / "ladies-50th-anniversary" / "index.html",
        )
        for page in pages:
            with self.subTest(page=page):
                content = page.read_text(encoding="utf-8")
                self.assertIn('id="category-filter"', content)
                self.assertIn('id="include-finished-filter"', content)
                self.assertIn("終了済みも表示", content)
                self.assertIn('class="mb-4 flex items-center gap-2 px-2"', content)
                self.assertIn('aria-label="種目"', content)
                self.assertIn('<select\n          id="schedule-filter"', content)
                self.assertIn('class="w-24 shrink-0 rounded-lg border', content)
                self.assertIn('class="ml-auto w-[10.4rem] shrink-0 rounded-lg border', content)
                self.assertNotIn(">大会スケジュール</p>", content)
                self.assertNotIn(">種目</label>", content)
                self.assertLess(
                    content.index('id="schedule-filter"'),
                    content.index('id="include-finished-filter"'),
                )
                self.assertLess(
                    content.index('id="include-finished-filter"'),
                    content.index('id="category-filter"'),
                )
                self.assertIn('<option value="">すべて</option>', content)
                self.assertEqual(content.count('id="refresh-interval"'), 1)
                for interval, label in (
                    ("0", "オフ"),
                    ("60000", "1分"),
                    ("300000", "5分"),
                    ("600000", "10分"),
                    ("900000", "15分"),
                    ("1800000", "30分"),
                    ("3600000", "1時間"),
                ):
                    self.assertIn(
                        f'<option value="{interval}"'
                        f'{" selected" if interval == "0" else ""}>{label}</option>',
                        content,
                    )
                self.assertIn('src="../../app.js"', content)
                self.assertIn('style="color: #E91E63">B</span>', content)

    def test_ladies_50th_anniversary_tournament_is_listed_and_configured(self):
        portal = (ROOT / "config.js").read_text(encoding="utf-8")
        tournament = ROOT / "tournaments" / "ladies-50th-anniversary"
        config = (tournament / "config.js").read_text(encoding="utf-8")

        self.assertIn('id: "ladies-50th-anniversary"', portal)
        self.assertIn('name: "三重県レディース創立50周年記念大会"', portal)
        self.assertIn('tournamentName: "三重県レディース創立50周年記念大会"', config)
        self.assertIn(
            "https://docs.google.com/spreadsheets/d/e/"
            "2PACX-1vTOgkQnm3DA9KIQdwrpcPX1mNcNydLAkQ8PWQu_QRWX1TAvz-p1p5uTK3l3"
            "Pem3lNwjOTZc_ypLQY6b/pub?gid=820125409&single=true&output=csv",
            config,
        )

    def test_integration_pages_use_matching_config_and_csv(self):
        for tournament_id, tournament_type in (
            ("ct-indiv", "個人戦"),
            ("ct-team", "団体戦"),
        ):
            with self.subTest(tournament_id=tournament_id):
                directory = ROOT / "tournaments" / tournament_id
                config = (directory / "config.js").read_text(encoding="utf-8")
                self.assertIn(f'tournamentName: "{tournament_type}結合テスト"', config)
                self.assertRegex(
                    config,
                    r'csvUrl: "https://docs\.google\.com/spreadsheets/d/e/[^"]+/pub\?',
                )
                self.assertIn("output=csv", config)
                self.assertTrue((directory / "matches.csv").is_file())

    def test_individual_sample_has_categories_and_status(self):
        headers, rows = self.read_csv(ROOT / "tournaments" / "test-indiv" / "matches.csv")
        self.assertIn("category", headers)
        self.assertIn("status", headers)
        self.assertEqual(
            {row["category"] for row in rows},
            {"男子シングルス", "女子シングルス"},
        )
        self.assertTrue(all(not row["teamMatchId"] for row in rows))

    def test_team_samples_omit_club_columns_and_use_one_number_per_team_match(self):
        for tournament_id in ("test-team", "ct-team"):
            headers, rows = self.read_csv(
                ROOT / "tournaments" / tournament_id / "matches.csv"
            )
            with self.subTest(tournament_id=tournament_id):
                self.assertNotIn("homeClub", headers)
                self.assertNotIn("awayClub", headers)
                self.assertNotIn("status", headers)
                grouped = {}
                for row in rows:
                    grouped.setdefault(row["teamMatchId"], []).append(row)
                    self.assertTrue(row["teamMatchId"])
                    self.assertTrue(
                        all(row[column] for column in SCORE_COLUMNS if column.endswith("1"))
                    )

                self.assertEqual(len(grouped), 2)
                for team_match_id, matches in grouped.items():
                    with self.subTest(team_match_id=team_match_id):
                        self.assertEqual(len(matches), 3)
                        self.assertEqual(len({match["matchNumber"] for match in matches}), 1)


class ScoreLayoutTests(unittest.TestCase):
    def test_point_score_rows_cannot_wrap_on_narrow_screens(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("flex flex-nowrap items-center justify-center whitespace-nowrap", app)
        self.assertIn('scoreRow.style.whiteSpace = "nowrap";', app)
        self.assertIn('element("span", "shrink-0", homeScore || "-")', app)
        self.assertIn('element("span", "shrink-0", awayScore || "-")', app)

    def test_point_score_panel_does_not_expand_to_fill_available_width(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("w-fit min-w-[4rem] flex-none", app)
        self.assertNotIn("min-w-0 flex-1 rounded-lg border border-slate-100 bg-slate-50", app)


class RefreshIntervalTests(unittest.TestCase):
    def test_refresh_interval_can_be_disabled_or_changed(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("refreshIntervalSelect.addEventListener(\"change\", updateRefreshInterval)", app)
        self.assertIn("window.clearTimeout(refreshTimerId)", app)
        self.assertIn("interval > 0", app)
        self.assertIn("window.setTimeout(", app)
        self.assertIn("fetchMatchData().finally(updateRefreshInterval)", app)
        self.assertIn("document.addEventListener(\"visibilitychange\"", app)
        self.assertIn("signal: controller.signal", app)
        self.assertIn("buildFreshCsvUrl(config.csvUrl.trim())", app)
        self.assertIn("url.searchParams.set(\"_livescore\"", app)


class TournamentPublicationTests(unittest.TestCase):
    def test_managed_tournaments_check_active_before_loading_scores(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        status_check = app.index("const isActive = await fetchTournamentIsActive")
        csv_fetch = app.index("const response = await fetch(buildFreshCsvUrl")

        self.assertLess(status_check, csv_fetch)
        self.assertIn('action: "getIsActive"', app)
        self.assertIn("typeof result.isActive !== \"boolean\"", app)
        self.assertIn('if (!isActive)', app)
        self.assertIn("この大会は現在公開されていません。", app)
        self.assertIn("公開状態を確認できないため、スコアを表示していません。", app)

    def test_live_and_integration_tournaments_use_management_ids(self):
        expected_ids = {
            "ladies-50th-anniversary": (
                "413c4908494c49f2d5fbcce2e37a60b6ccbd25ddf11003a34a58d8a4e801e4ff"
            ),
            "ct-indiv": "ct-indiv",
            "ct-team": "ct-team",
        }
        for tournament_id, management_id in expected_ids.items():
            with self.subTest(tournament_id=tournament_id):
                config = (
                    ROOT / "tournaments" / tournament_id / "config.js"
                ).read_text(encoding="utf-8")
                self.assertIn(f'tournamentId: "{management_id}"', config)
                self.assertIn("managementApiUrl:", config)


class FinishedMatchFilterTests(unittest.TestCase):
    def test_finished_filter_handles_individual_and_team_matches(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn('includeFinishedFilter.addEventListener("change", renderSelectedMatches)', app)
        self.assertIn("includeFinishedFilter.checked || !isFinished(match)", app)
        self.assertIn("const teamSetCounts = new Map()", app)
        self.assertIn("return counts ? counts.home >= 2 || counts.away >= 2 : false", app)
        self.assertNotIn('match.status !== "終了"', app)
        self.assertIn("const finished = hasScore && (home >= 2 || away >= 2)", app)
        self.assertIn('element(\n        "span",\n        "rounded-md border px-2 py-0.5 text-xs font-semibold text-white",\n        "試合終了",', app)
        self.assertIn('finishedBadge.style.backgroundColor = "#E91E63"', app)
        self.assertIn(
            '"rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 '
            'text-xs font-semibold text-slate-600",\n        match.round,',
            app,
        )
        self.assertIn("makeMatchHeader(match, null, finished)", app)
        self.assertIn("makeMatchHeader(group, affordance, finished)", app)
        self.assertIn("selectedScheduleDate = dates[0] || \"\"", app)
        self.assertIn('scheduleFilter.addEventListener("change"', app)


if __name__ == "__main__":
    unittest.main()
