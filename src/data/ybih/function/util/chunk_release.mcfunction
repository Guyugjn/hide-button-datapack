# 执行者是即将退出的持有标记，执行位置与标记一致。
tag @s remove ybih_chunk_ref
execute if entity @s[tag=ybih_chunk_owned] run function ybih:util/chunk_release_owned
