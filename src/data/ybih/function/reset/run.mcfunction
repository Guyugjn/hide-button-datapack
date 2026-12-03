# ybih:reset/run —— 清空全部对局数据
function ybih:game/bonus_reset
scoreboard players add #buff_epoch ybih.config 1

# 围观展示卡在半途时留在世界里的按钮，cleanup_all 里已经先扫方块再收标记，
# 这里不再重复 —— 那条清扫必须早于任何 kill，写在这一行后面就已经太晚了
function ybih:util/cleanup_all
function ybih:player/return_to_center
function ybih:util/remove_wait_room
function ybih:util/border_reset
execute as @a[tag=ybih_show_owner] run function ybih:game/showcase_glow_clear
execute as @a[tag=ybih_current] run function ybih:game/current_clear
execute as @a[tag=ybih_show_nv] run function ybih:player/showcase_exit
execute as @a[tag=ybih_gm_creative] run function ybih:player/restore_gamemode
execute as @a[tag=ybih_gm_survival] run function ybih:player/restore_gamemode
execute as @a[tag=ybih_gm_adventure] run function ybih:player/restore_gamemode
# 观战夜视同理：player/spectate 发的，player/buff_guard 会一直按凭据续期，
# 重置就得连凭据一起收掉，否则它会跨存档一直亮着
effect clear @a[tag=ybih_spect_nv] minecraft:night_vision
tag @a remove ybih_spect_nv
scoreboard players set @a ybih.score 0
scoreboard players reset * ybih.board
scoreboard players set @a ybih.placed 0
scoreboard players set @a ybih.turn 0
scoreboard players set @a ybih.id 0
scoreboard players set @a ybih.owner_id 0
scoreboard players set @a ybih.finds 0
scoreboard players set @a ybih.t_first 999999
scoreboard players set @a ybih.trigger 0
scoreboard players set @a ybih.used -1
scoreboard players set @a ybih.used_bid 0
function ybih:room/ttt_reset
scoreboard players set #room_timer ybih.config 0
tag @a remove ybih_player
tag @a remove ybih_top
tag @a remove ybih_ranked
tag @a remove ybih_pressed
tag @a remove ybih_user
tag @a remove ybih_ray_found
tag @a remove ybih_presser
# 「已按旁观接管过」的一次性凭据属于本局，重置一并作废
tag @a remove ybih_spec_once
execute as @a[tag=ybih_buffed] run function ybih:player/clear_buff
scoreboard players set #state ybih.config 0
scoreboard players set #timer ybih.config 0
scoreboard players set #next_id ybih.config 1
scoreboard players set #seq ybih.config 0
scoreboard players set #round ybih.config 0
scoreboard players set #cycle ybih.config 0
scoreboard players set #button_count ybih.config 0
# 超时欠账属于本局：编号会被下一局从 1 重发，留着它会让新局里恰好抽到同一编号的人被误扣
scoreboard players set #hide_id ybih.config 0
scoreboard players set #owed ybih.config 0
scoreboard players set #tick ybih.config 0
scoreboard players set #gained ybih.config 0
scoreboard players set #ranked ybih.config 0
scoreboard players set #seekers_total ybih.config 0
# 保底结算的闸门与账目属于本局，一并归零
scoreboard players set #bonus_done ybih.config 0
scoreboard players set #bonus_count ybih.config 0
function ybih:game/bar_hide
tellraw @a {{TXT_S}}[你的按钮我来藏] 已重置{{TXT_M}}green{{TXT_E}}
