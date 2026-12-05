# 先清上部和装饰，再拆支撑层；最后一层兼顾旧房地基。
{{ROOM_SEAT_CLEAR}}
fill ~-7 ~2 ~-7 ~7 ~8 ~7 air
fill ~-7 ~1 ~-7 ~7 ~1 ~7 air
fill ~-7 ~ ~-7 ~7 ~ ~7 air
fill ~-7 ~-1 ~-7 ~7 ~-1 ~7 air
execute if entity @s[tag=ybih_chunk_ref] run function ybih:util/chunk_release
kill @s
