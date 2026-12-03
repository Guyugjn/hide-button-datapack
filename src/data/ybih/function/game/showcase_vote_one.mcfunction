# ybih:game/showcase_vote_one —— 统计当前在线参赛者及其投票
scoreboard players add #show_voters ybih.config 1
execute if score @s ybih.vote = #show_bid ybih.config run scoreboard players add #show_votes ybih.config 1
