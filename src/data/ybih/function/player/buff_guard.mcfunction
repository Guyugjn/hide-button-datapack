# ybih:player/buff_guard —— 每秒把对局保险顶回去
# 死亡会清空全部状态效果，喝牛奶、被外部 /effect clear 也一样，而这些都不会摘掉
# ybih_buffed 标签。只有保护代次仍有效才续期，正常收官不会改变代次。
#
# 夜视与高亮走另一套路子，各自有凭据，不变量都是「有凭据 = 现在该有这份效果」：
# 状态与代次在 player/on_join 核对；这里只续期有效的旁观夜视。
#
# 观战夜视：凭据 ybih_spect_nv，不变量「有凭据 = 此刻在旁观」
# 围观夜视：凭据 ybih_show_nv，不变量「有凭据 = 此刻在围观阶段」
# 围观高亮：凭据 ybih_show_owner，不变量「有凭据 = 此刻在围观阶段，且自己就是当前物主」
# 藏匿观战夜视：凭据 ybih_current，不变量「有凭据 = 此刻是本轮的藏匿者」。
# 这一条跨两个阶段（藏匿时他在冒险模式里，搜寻时才转成旁观），
# 判据要看阶段加编号，与上面三条都不同，单独写在文件末尾
#
# 这四条不是多余的保险：收尾点（showcase_end / cleanup_end / reload_cleanup /
# reset）用的全是 @a，只够得到当时在线的人。断开连接的人会把标签连同剩余时长
# 一起存进存档 —— 效果时长在离线期间不递减，重连后他仍旧带着那份效果。
# 夜视只是亮着，发光却是穿墙可见的轮廓：掉线的物主带着它回到对局，
# 全程都会被人隔着墙看见。
#
# 高亮还多一层：game/showcase_bar 只要看到「还有谁带着 ybih_show_owner」，
# 就会把那个人的名字写进 Boss 栏标题。所以过期的凭据不只是残留，
# 还会让整轮围观显示错的人是谁

scoreboard players set #buff_timer ybih.config 20
execute as @a[tag=ybih_buffed] unless score @s ybih.buff_epoch = #buff_epoch ybih.config run function ybih:player/clear_buff
execute as @a[tag=ybih_buffed] if score @s ybih.buff_epoch = #buff_epoch ybih.config run function ybih:player/apply_buff

execute as @a[tag=ybih_spect_nv,gamemode=spectator] run effect give @s minecraft:night_vision 60 0 true
execute as @a[tag=ybih_spect_nv,gamemode=!spectator] run effect clear @s minecraft:night_vision
execute as @a[tag=ybih_spect_nv,gamemode=!spectator] run tag @s remove ybih_spect_nv

execute if score #state ybih.config matches 3 if score #mode ybih.config matches 2 as @a[tag=ybih_current,tag=ybih_player] if score @s ybih.era = #era ybih.config if score @s ybih.id = #hide_id ybih.config run effect give @s minecraft:night_vision 60 0 true
