#!/bin/sh
# One-off Yule announcement: the e-mail to every player with an address and
# the same news in every player's in-game mailbox. Run from the box's crontab
# at 2026-12-10 05:00 UTC (06:00 Prague); .sent stops a second run, so a
# re-fired cron line or a manual retry cannot mail anyone twice.
cd /home/ubuntu/folkidle || exit 1
D=ops/mail/yule-2026
[ -e "$D/.sent" ] && { echo "already sent"; exit 0; }
touch "$D/.sent"
python3 ops/mail/send-announcement.py "$D" --subject "❄️ Yule začíná: Karachun přichází a tvoje vesnice je pod sněhem" --send
C=$(docker ps -qf name=postgres | head -1)
docker exec -i "$C" psql -U folkidle -d folkidle -v ON_ERROR_STOP=1 -v msg="$(cat "$D/game-mail.txt")" <<'SQL'
insert into "MailboxInstances" ("PlayerId", "BaseItemId", "QualityTier", "Quantity", "IsClaimed", "IsPending",
  "GoldAttachment", "ReceivedTimestamp", "MessageText", "SenderName", "DiamondAttachment")
select "Id", '', 0, 0, false, false, 0, extract(epoch from now())::bigint, :'msg', 'FolkIdle', 0 from "PlayerRecords";
SQL
echo "done $(date -u +%FT%TZ)"
