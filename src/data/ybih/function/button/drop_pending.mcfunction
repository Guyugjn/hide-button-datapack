# ybih:button/drop_pending —— 只删待确认标记，不动方块（以标记为执行者）

execute at @s run function ybih:util/chunk_release
kill @s
