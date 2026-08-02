-- Privacy-safe AP-05 trainer extract.
--
-- Output contains no game ID, raw account ID, name, email, command, snapshot,
-- or complete state document. account_group is an extract-local dense rank used
-- only to keep one person's games on the same side of the evaluation split.
WITH eligible_sessions AS (
  SELECT
    dense_rank() OVER (ORDER BY owner_user_id) AS account_group,
    completed_at::date AS completed_date,
    bot_count,
    difficulty,
    state_version,
    latest_state,
    final_stats
  FROM qwixx_game_sessions
  WHERE status = 'completed'
    AND mode = 'trainer'
    AND human_count = 1
    AND bot_count BETWEEN 1 AND 3
    AND difficulty IN ('beginner', 'standard', 'expert')
    AND state_version = 1
    AND owner_user_id IS NOT NULL
    AND completed_at IS NOT NULL
    AND final_stats IS NOT NULL
), human_games AS (
  SELECT eligible_sessions.*, human.value AS human_player
  FROM eligible_sessions
  CROSS JOIN LATERAL (
    SELECT player.value
    FROM jsonb_array_elements(final_stats -> 'players') AS player(value)
    WHERE player.value ->> 'kind' = 'human'
    LIMIT 1
  ) AS human(value)
), summarized_games AS (
  SELECT
    account_group,
    completed_date,
    bot_count,
    difficulty,
    state_version,
    (human_player ->> 'score')::numeric AS human_score,
    (human_player ->> 'won')::boolean AS won,
    bot_summary.opponent_mean_score,
    bot_summary.bot_policy,
    count(assessment.value)::integer AS assessed_decisions,
    round(avg((assessment.value ->> 'quality')::numeric), 6) AS mean_quality,
    count(*) FILTER (
      WHERE (assessment.value ->> 'quality')::numeric < 0.55
    )::integer AS blunders
  FROM human_games
  CROSS JOIN LATERAL (
    SELECT
      avg((bot.value ->> 'score')::numeric) AS opponent_mean_score,
      min(bot.value ->> 'botStrategy') AS bot_policy
    FROM jsonb_array_elements(final_stats -> 'players') AS bot(value)
    WHERE bot.value ->> 'kind' = 'bot'
    HAVING count(*) = bot_count
       AND count(DISTINCT bot.value ->> 'botStrategy') = 1
  ) AS bot_summary
  LEFT JOIN LATERAL (
    SELECT item.value
    FROM jsonb_array_elements(
      coalesce(
        jsonb_extract_path(
          latest_state,
          'assessments',
          human_player ->> 'id'
        ),
        '[]'::jsonb
      )
    ) AS item(value)
    WHERE item.value ->> 'signalVersion' IS NULL
       OR item.value ->> 'signalVersion' = 'training-signal-v1'
  ) AS assessment(value) ON true
  GROUP BY
    account_group,
    completed_date,
    bot_count,
    difficulty,
    state_version,
    human_player,
    bot_summary.opponent_mean_score,
    bot_summary.bot_policy
)
SELECT
  account_group::text AS account_group,
  completed_date::text AS completed_date,
  bot_count,
  difficulty,
  human_score,
  opponent_mean_score,
  won,
  assessed_decisions,
  mean_quality,
  blunders,
  state_version,
  bot_policy
FROM summarized_games
WHERE assessed_decisions > 0
  AND mean_quality BETWEEN 0 AND 1
  AND bot_policy = 'race-to-lock'
ORDER BY completed_date, account_group, bot_count, difficulty;
