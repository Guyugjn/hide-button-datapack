# ybih:room/admit —— 为新到的等候者登记撤离凭据并显示入场提示。
function ybih:room/register
execute at @s run playsound minecraft:block.beacon.activate player @s ~ ~ ~ 0.45 1.2
tellraw @s {{TXT_S}}暖木休息站 · 藏匿进度见物品栏上方{{TXT_M}}gold{{TXT_E}}
{{ROOM_SEAT_HELP}}
