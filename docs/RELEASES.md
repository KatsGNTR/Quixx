# Production release records

Every production deployment has two immutable provenance records:

1. the saved OpenAI Sites version, which retains its source commit and build
   archive;
2. a Git tag and GitHub release named `prod-sites-v<version>` pointing to the
   exact GitHub source commit.

Release notes record the migration set, validation result, and any operational
drills. Secrets, connection strings, write tokens, and state payloads are never
included.

## Releases

| Sites version | GitHub source | Migration set | Verification | Result |
| --- | --- | --- | --- | --- |
| 13 | `590e196` | `0000_smooth_sheva_callister.sql` | Initial production migration and persistence smoke tests | Superseded, known good |
| 14 | `48542fe` | `0000_smooth_sheva_callister.sql` | AP-01 tests, build, responsive browser QA, and iPad regression matrix | Superseded, rollback candidate |
| 15 | `prod-sites-v15` | `0000_smooth_sheva_callister.sql` | AP-02 CI, controlled failure, recovery drill, health queries, log audit, and production build | Superseded, rollback candidate |
| 16 | `prod-sites-v16` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql` | AP-03 recorder tests, sync visibility, isolated migration/maintenance drill, lifecycle health queries, and production build | Superseded, rollback candidate |
| 17 | `prod-sites-v17` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-04 owner isolation, cursor pagination, deterministic replay, export/deletion tests, isolated migration verification, and production smoke | Superseded, rollback candidate |
| 18 | `prod-sites-v18` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | Delayed-save recovery test, responsive action-bar QA at 1280/1024/800/720/390/360 pixels, production sync-log review, and Neon health query | Superseded, rollback candidate |
| 19 | `prod-sites-v19` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-05 calibration foundation, selectable one-to-three-bot trainer setup, full TypeScript/Python tests, production artifact smoke, and Neon aggregate gate review | Superseded, rollback candidate |
| 20 | `prod-sites-v20` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | History drain regression (`64 + 64 + 2`), full TypeScript/Python tests, production artifact smoke, worker-log review, and compact Neon health query | Superseded; ordinary browser transport remained defective |
| 21 | `prod-sites-v21` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | XHR acknowledgement and immediate beacon-safety regressions, full TypeScript/Python tests, production artifact smoke, sync-log review, and compact Neon verification | Superseded, rollback candidate |
| 22 | `prod-sites-v22` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | Race-referenced move review, uncapped real-opponent score ratio and state-version 1/2 replay regressions, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 23 | `prod-sites-v23` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | Deterministic full-table Race-shadow comparison, state-version 1/2/3 replay and shadow-forgery regressions, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 24 | `prod-sites-v24` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | Fixed-table Race Seat Shadow, state-version 1/2/3/4 replay and Seat-Shadow forgery regressions, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 25 | `prod-sites-v25` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-07 canonical automatic passes and Skip/Fail feedback, AP-08 bounded owner-scoped score trends, AP-09 deterministic randomized starts, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 26 | `prod-sites-v26` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-08 participant-local completed-game numbering with one connected score point per game, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 27 | `prod-sites-v27` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-08 observed score dots, participant-local least-squares regression, selected-player score/win/rank metrics, full TypeScript/Python tests, production artifact and private deployment verification | Superseded, rollback candidate |
| 28 | `prod-sites-v28` | `0000_smooth_sheva_callister.sql`, `0001_sour_silver_centurion.sql`, `0002_nasty_lenny_balinger.sql` | AP-07 1.6-second `Skipped`/`Wasted` feedback, mutually exclusive turn/player/winner overlays, full TypeScript/Python tests, production artifact and private deployment verification | Current |

The GitHub release for each tag is the detailed completion record. Sites
Version 27 retains the immediately preceding production source and archive and
is the rollback candidate for version 28.

## Recording a release

After a successful deployment:

1. create `prod-sites-v<version>` at the deployed GitHub commit;
2. create a GitHub release for that tag;
3. record the Sites version, source commit, migration set, CI run, drills, and
   smoke-test result in the release notes;
4. update the current version in `AGENTS.md` and `OPERATIONS.md` as part of the
   release source whenever the next version is known before deployment.
