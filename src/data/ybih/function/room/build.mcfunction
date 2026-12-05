# ybih:room/build —— 以大厅标记为原点布置 13×13 暖木休息站，高 6 格。
# 地板与四壁均为实心块；只有朝上的天窗透光。
fill ~-6 ~ ~-6 ~6 ~5 ~6 spruce_planks
fill ~-5 ~1 ~-5 ~5 ~4 ~5 air
fill ~-5 ~1 ~-6 ~5 ~4 ~-6 oak_planks
fill ~-5 ~1 ~6 ~5 ~4 ~6 oak_planks
fill ~-6 ~1 ~-5 ~-6 ~4 ~5 oak_planks
fill ~6 ~1 ~-5 ~6 ~4 ~5 oak_planks

# 四根立柱与屋顶深木梁。
fill ~-6 ~1 ~-6 ~-6 ~5 ~-6 dark_oak_log[axis=y]
fill ~6 ~1 ~-6 ~6 ~5 ~-6 dark_oak_log[axis=y]
fill ~-6 ~1 ~6 ~-6 ~5 ~6 dark_oak_log[axis=y]
fill ~6 ~1 ~6 ~6 ~5 ~6 dark_oak_log[axis=y]
fill ~-5 ~4 ~-6 ~5 ~4 ~-6 dark_oak_log[axis=x]
fill ~-5 ~4 ~6 ~5 ~4 ~6 dark_oak_log[axis=x]
fill ~-6 ~4 ~-5 ~-6 ~4 ~5 dark_oak_log[axis=z]
fill ~6 ~4 ~-5 ~6 ~4 ~5 dark_oak_log[axis=z]
fill ~-5 ~5 ~-3 ~5 ~5 ~-3 stripped_spruce_log[axis=x]
fill ~-5 ~5 ~3 ~5 ~5 ~3 stripped_spruce_log[axis=x]
fill ~-3 ~5 ~-2 ~-3 ~5 ~2 stripped_spruce_log[axis=z]
fill ~3 ~5 ~-2 ~3 ~5 ~2 stripped_spruce_log[axis=z]
fill ~-2 ~5 ~-2 ~2 ~5 ~2 orange_stained_glass

# 浅色边线框住地毯，四周留出过道；标记正上方必须是中央地毯。
fill ~-3 ~1 ~-2 ~3 ~1 ~2 white_carpet
fill ~-2 ~1 ~-1 ~2 ~1 ~1 minecraft:{{WAIT_ROOM_CARPET}}

# 南北分段长椅，东西各一个靠墙坐席；低半边均朝向大厅内部。
execute align xyz positioned ~0.5 ~ ~0.5 run function ybih:room/benches

# 四角边几与盆栽；暖灯悬在头顶，中央落点和过道保持无障碍。
setblock ~-5 ~1 ~-5 stripped_spruce_log[axis=y]
setblock ~5 ~1 ~-5 stripped_spruce_log[axis=y]
setblock ~-5 ~1 ~5 stripped_spruce_log[axis=y]
setblock ~5 ~1 ~5 stripped_spruce_log[axis=y]
setblock ~-5 ~2 ~-5 potted_fern
setblock ~5 ~2 ~-5 potted_oxeye_daisy
setblock ~-5 ~2 ~5 potted_oxeye_daisy
setblock ~5 ~2 ~5 potted_fern
setblock ~-4 ~4 ~-3 lantern[hanging=true]
setblock ~4 ~4 ~-3 lantern[hanging=true]
setblock ~-4 ~4 ~3 lantern[hanging=true]
setblock ~4 ~4 ~3 lantern[hanging=true]
setblock ~0 ~4 ~-4 lantern[hanging=true]
setblock ~0 ~4 ~4 lantern[hanging=true]
