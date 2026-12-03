# ybih:game/cleanup_end —— 整局结束：清场并还原玩家状态
function ybih:game/bonus_reset

function ybih:game/cleanup_buttons
# 等待室由拆除入口单独撤离。
function ybih:player/return_to_center
# 按钮方块与区块引用由 cleanup_all 统一清理；本函数只恢复玩家的围观状态。
execute as @a[tag=ybih_show_owner] run function ybih:game/showcase_glow_clear
execute as @a[tag=ybih_show_nv] run function ybih:player/showcase_exit
# 观战夜视（player/spectate 发的，凭据 ybih_spect_nv）也在整局结束时回收：
# player/buff_guard 会按凭据一直续期，不在这里收就跨局跨存档一直亮着。
# 它只由 player/spectate 发出、入队时（player/join_game）会失效，不会落到参赛者身上
effect clear @a[tag=ybih_spect_nv] minecraft:night_vision
tag @a remove ybih_spect_nv
execute as @a[tag=ybih_gm_creative] run function ybih:player/restore_gamemode
execute as @a[tag=ybih_gm_survival] run function ybih:player/restore_gamemode
execute as @a[tag=ybih_gm_adventure] run function ybih:player/restore_gamemode
tag @a remove ybih_player
tag @a remove ybih_top
tag @a remove ybih_ranked
tag @a remove ybih_pressed
tag @a remove ybih_user
tag @a remove ybih_ray_found
# 按下播报用的临时标记：它本该在 press_broadcast 末尾自己摘掉，
# 这里再兜一次，免得中途出错时留到下一局，让无关的人被当成「按下者」报出来
tag @a remove ybih_presser
# 「已按旁观接管过」的一次性凭据属于本局：留着它，下一局中途进服的人
# 就不再被接管成旁观，player/active_state 会以为他早被处理过
tag @a remove ybih_spec_once
scoreboard players set @a ybih.trigger 0
scoreboard players set @a ybih.id 0
scoreboard players set @a ybih.used -1
scoreboard players set @a ybih.used_bid 0
# 等待室的棋局属于本局，整局结束时清掉，下一局不会带着上一局的残局开门
# 棋子书本身不收回：凭据 ybih_ttt_booked 一直挂着，反复进出等待室不会越攒越多，
# 而书已经拿到手上的人下一局还能直接翻。收回书就会与这份凭据脱节
function ybih:room/ttt_reset
scoreboard players set #room_timer ybih.config 0
scoreboard players set #state ybih.config 0
scoreboard players set #timer ybih.config 0
scoreboard players set #round ybih.config 0
scoreboard players set #cycle ybih.config 0
scoreboard players set #seekers_total ybih.config 0
scoreboard players set #ranked ybih.config 0
function ybih:game/bar_hide
function ybih:util/remove_wait_room
function ybih:util/border_reset
