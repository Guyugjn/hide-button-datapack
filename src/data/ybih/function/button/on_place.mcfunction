# ybih:button/on_place —— 放置方块触发入口（advancement 奖励函数）
# 只有当前轮次的藏匿者、且本回合还没藏过，才会注册

function ybih:button/check_hider
execute if score #valid_hider ybih.config matches 1 run function ybih:button/try_register
advancement revoke @s only ybih:button_placed
