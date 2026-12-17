// Game-value reference. The keys below are config paths or shared field names.
// Keep units beside the edit control. Never convert the value sent to the server.
const reference = (() => {
const fields = Object.create(null);
function add(unit, entries) {
  for (const line of entries.trim().split("\n")) {
    const [keys, ...words] = line.trim().split(" ");
    for (const k of keys.split("|")) fields[k] = {unit, text: words.join(" ")};
  }
}
add("coins", `
Price Purchase cost for this item. Zero makes it free if its unlock conditions are met.
BaseCoins Starting sale value before weight, size and mutation bonuses.
Coins|RewardCoins Currency paid when the objective is completed.
LaunchFare Fare charged to the skiff captain for a rental launch.
RentalFare Fare charged to the skiff captain when launching the rental Tide Runner.
Engine Price of the faster skiff engine.
LegacyHoldRefund One-time reimbursement for players who bought the retired hold upgrade.
ENTRY_COST_COINS Price to board a scheduled expedition.
TRAINING_POTION_PRICE Cost of one strength training potion.
XP_POTION_PRICE Cost of one fishing XP potion.
LUCK_POTION_PRICE Cost of one luck potion.
MidasLifetimeEarnings Total earnings needed to buy Midas. Spending money does not lower this counter.
`);
add("XP", `
BaseXP Starting fishing experience for landing this species before bonuses.
RewardXP|XP Experience awarded for completing this objective.
FISHING_BASE_XP Starting requirement for the fishing level curve. Increasing it slows leveling.
STRENGTH_BASE_XP Starting requirement for strength levels before growth applies.
STRENGTH_XP_PER_REP Strength experience for one completed repetition before boosts.
`);
add("seconds", `
DurationSeconds Time available to defeat the boss before it escapes.
EmptyGraceSeconds Time the encounter stays open without participants.
EscapeCooldownSeconds Delay before another attempt after the boss escapes.
RejoinDelaySeconds Wait before an angler can rejoin the fight.
VictoryCooldownSeconds Delay before the boss can return after a victory.
Duration Total time for the cast animation.
ReleaseTime Time from the start of the animation until the line launches.
HoldTime How long the interaction must be held to complete a theft.
FreshCatchProtection Time a new catch is protected from theft.
ThiefCooldown Wait after a theft before the thief can try again.
CheckEvery Time between bird theft rolls. Shorter intervals give more attempts.
Cooldown Delay before the bird can try another theft.
Warning Advance warning before the bird strikes.
FadeSeconds Transition time between weather conditions.
IncomingSeconds Length of the storm warning before the storm arrives.
ClearingSeconds Time for storm effects to fade out.
FrontGuardSeconds Buffer around storm timing to avoid overlapping a cold front.
WaitSeconds Waiting period at this route's landing.
LaunchClearanceSeconds Time allowed to clear the launch area.
PartyInviteSeconds How long the invitation stays valid.
OutOfBoundsSeconds Time outside the navigation boundary before recovery.
NavigationTimeoutSeconds Time allowed for automated navigation before fallback recovery.
BITE_REACTION_WINDOW How long the player has to set the hook after a bite.
BITE_WAIT_MIN_RAW Shortest base wait rolled before bite-rate modifiers.
BITE_WAIT_MAX_RAW Longest base wait rolled before bite-rate modifiers.
BITE_WAIT_MIN_CLAMP Lower bound after environmental bite rates, before gear reductions.
BITE_WAIT_MAX_CLAMP Upper bound after environmental bite rates, before gear reductions.
MinimumBiteSeconds Shortest regular wait after combined gear effects. Instant bites use their own delay.
InstantDelay Time to the bite when Chrono-Cast activates on a blind cast.
BOBBER_FLIGHT_MIN_TIME Shortest flight from release to splashdown.
BOBBER_FLIGHT_MAX_TIME Longest flight from release to splashdown.
CAST_READY_DURATION Delay before the cast timing marker starts moving.
CAST_RESULT_DISPLAY_TIME How long the cast grade remains visible.
CAST_SWEEP_DURATION Default time for the cast marker to cross the meter. Named speed settings can override it.
SweepDuration Time for one sweep of the cast meter at this speed. Lower values require quicker reactions.
MAX_CHARGE_TIME Time to reach full charge where charge casting is used.
CIRCLE_DURATION_MAX Longest time a visible fish circles the lure.
CIRCLE_DURATION_MIN Shortest time a visible fish circles the lure.
COLD_FRONT_LULL_DURATION Length of the slow bite period during a cold front.
COLD_FRONT_SURGE_DURATION Length of the faster bite period during a cold front.
DAY_NIGHT_PHASE_SECONDS Length of one daytime or nighttime phase.
SEASON_DURATION_SECONDS Time before the season changes.
MINIGAME_GRACE_SECONDS Initial time during which missing the target does not cost line.
SnapDeadlineMin Shortest possible rescue window when the spool empties, before line bonuses.
SnapDeadlineMax Longest possible rescue window when the spool empties, before line bonuses.
Grace Extra time added to the line-break deadline.
STRENGTH_REP_INTERVAL Base time between completed lifts before tap bonuses.
STRENGTH_TAP_WINDOW_SECONDS Recent time used to measure tapping speed.
FISHING_POTION_MAX_STACK Most remaining time that can be banked for each fishing potion.
LUCK_POTION_DURATION Luck boost time added by one potion.
TRAINING_POTION_DURATION Training boost time added by one potion.
XP_POTION_DURATION Fishing XP boost time added by one potion.
ACTIVE_DURATION_SECONDS Fishing time on the expedition after boarding.
BOARDING_DURATION_SECONDS How long the expedition accepts passengers.
CYCLE_INTERVAL_SECONDS Time between scheduled expedition cycles.
ExpirySeconds Time without a catch before Momentum expires.
StaticDuration How long Static Recovery widens the tracking target.
FractureDuration Length of the slower fish movement and boosted reeling phase.
`);
add("studs", `
SwimRadius How far the boss can roam from its encounter center.
MaxRange Farthest distance from the cart at which the bird can attempt a theft.
FollowDistance Gap the cart tries to maintain behind its owner.
MinCastDistance Shortest cast possible with this rod.
MaxCastDistance Farthest cast before line distance bonuses.
Reserve Full line available at the start of a fight, separate from casting distance.
SaveRecoverStuds Amount the angler must reel back to cancel the snap deadline.
ATTRACTION_RANGE Maximum distance at which a swimming fish notices a cast.
CIRCLE_RADIUS How far a fish circles from the lure.
PIER_END_Z World Z position used as the end of the pier for fish placement.
PIER_HALF_WIDTH Distance from the pier centerline to either side.
SPAWN_X_RANGE Horizontal range used to place visible fish.
SURFACE_DEPTH_OFFSET Depth below the water surface where fish swim.
BOARDING_AREA_RADIUS Distance from the boarding point that counts as being in the queue.
DECK_EDGE_TOLERANCE Extra horizontal allowance near the expedition rails.
DECK_HEIGHT_TOLERANCE Vertical allowance for jumping above the expedition deck.
RETURN_HEIGHT Vertical offset when placing returning anglers.
WATER_SURFACE_Y World height used for water contact. Changing it alone leaves terrain at its old height.
BOBBER_ARC_HEIGHT Extra height at the peak of the cast.
BOBBER_BOB_AMPLITUDE Legacy float amplitude. The current waterline controller uses its own small offset.
MAX_CAST_ORIGIN_OFFSET Maximum distance from the character for a valid cast origin.
DISTANCE_LUCK_MIN_STUDS Cast distance at which extra distance luck starts.
DISTANCE_LUCK_SPAN_STUDS Additional distance to reach the full distance bonus.
BerthRadius Distance from the landing berth that counts as docked.
BoardingRadius How close a passenger must be to board.
BoundaryBrakeDistance Distance from the ocean edge at which the boat begins slowing.
BoundaryClearance Safety gap kept between the skiff and ocean edge.
FishLoadMargin Extra distance outside a route where fish can load.
MooringRadius How close the boat needs to be to the mooring point.
LightPoolRadius Size of the area where fish gather around dock lights.
TalkDistance Maximum distance to interact with the quest giver.
ArriveRadius How close the player must get for the guide to count an arrival.
FishingRadius Distance around the objective that qualifies for fishing guidance.
RingRadius Size of the visible quest destination ring.
VisitRadius How close the player must get to register a visit.
MeetRadius Range within which the player can meet this local.
NameRadius Distance at which a local's name becomes visible.
FogBand Studs of fog outside each island circle; the island stays rendered until you leave this band. Updates live in-game and clamps ExitRadius so neighbor rings never overlap.
Clearance Studs between an outer island's farthest edge (including its pier) and its render circle. Updates outer island Radius live unless that island's Radius is overridden directly.
FogHeight Height of the island fog banks above sea level. Updates live in-game.
BankSpacing Spacing between fog bank emitters around each island ring (lower = denser ring, more parts). Updates live in-game.
ActiveDistance Maximum distance at which island fog banks emit particles. Updates live in-game.
ExitRadius Outer edge of this island's fog band; the island stays rendered until you pass this distance. Updates live in-game.
X|Y|Z World position of this map marker along the named axis. Y is height.
MinX|MaxX|MinZ|MaxZ Coordinate of this map edge. Changing it affects how positions line up with the map.
`);
add("studs/s",`
SWIM_SPEED|SwimSpeed Normal swimming speed.
APPROACH_SPEED How fast a visible fish travels toward a cast.
PayoutPerSec Base line taken each second while the player misses the target.
RecoverPerSec Base line recovered each second on target.
StartingSpeed Cruising speed with the standard skiff engine.
UpgradedSpeed Cruising speed with the upgraded engine.
AreaSpeedCap Maximum boat speed in a fishing area.
CastSpeedLimit Fastest boat speed at which a cast can begin.
LineSpeedLimit Speed threshold for keeping a fishing line in the water.
BaseSpeed Base cruising speed for owned and rental skiffs before upgrades or hull perks.
LegacyRentalSpeed Cruising speed for rental skiffs with the legacy Engine II pass.
`);
add("fraction", `
MinimumContributionFraction Share of total boss health one angler must remove to qualify for the victory reward.
LightWaypointChance Chance that a dock fish chooses a green light as its next destination.
GodPackChance Chance for an opened pack to become a special high-rarity pack.
GodPackPrismatic Share of God Pack cards printed Prismatic. The remainder are Gold.
AllSales Extra sale value applied to every qualifying catch.
FishingXP Additional fishing experience for a completed set.
MutationLuck Extra mutation luck on eligible swimming fish.
OffshoreSale Extra value for fish caught during an expedition.
RainforestSale Extra value for catches from the rainforest.
SaleCap Maximum combined sale bonus awarded by card sets.
WeightPull Reduction to extra resistance from heavy fish.
PityStep Chance added after an unsuccessful upgrade attempt.
Chance Probability of this outcome on each eligible roll.
BaseChance Starting chance for this outcome before modifiers and caps.
LineBenefit Share of the equipped line's loss reduction that also reduces line payout.
LossReduction Fraction of progress loss prevented while missing the target. Also contributes to line retention.
LuckBonus Extra luck added to base fishing luck while equipped.
SCHOOL_CHANCE Chance to spawn a school instead of a lone fish.
CAST_TARGET_EDGE_MARGIN Empty space reserved at each end of the meter when placing the target.
CAST_TARGET_MAX|CAST_TARGET_MIN Fixed cast target boundary used by older meter logic. Random targets use width and margin.
CAST_TARGET_MAX_WIDTH Widest possible target as a share of the cast meter.
CAST_TARGET_MIN_WIDTH Narrowest possible target as a share of the cast meter.
CAST_TIMING_TOLERANCE Largest accepted difference between the client and server meter positions.
DEFAULT_CAST_POWER Share of available casting range used when there is no timed input.
COLD_FRONT_CHANCE Probability of a cold front on each eligible check.
COLLECTION_LUCK_PER_SECTION Luck awarded for a fully discovered fishing section. Partial collections earn a share.
LEVEL_LUCK_CAP Largest total luck bonus from fishing levels.
LEVEL_LUCK_PER_LEVEL Extra fishing luck granted by each level.
FISHING_TRAINING_XP_BONUS_PER_LEVEL Extra training XP per qualifying fishing level.
MUTATION_TOTAL_CAP Maximum combined probability of non-normal mutations.
SIZE_MODIFIER_TOTAL_CAP Maximum combined probability of a non-regular size.
STRENGTH_LEVEL_XP_BONUS_PER_LEVEL Training XP bonus earned per strength level.
STRENGTH_MAX_REEL_BONUS Upper limit approached by the strength bonus to reel progress.
STRENGTH_TAP_MAX_REDUCTION Largest fraction of a lifting interval that tapping can remove.
STRENGTH_TAP_MAX_XP_BONUS Maximum additional XP earned from rapid tapping.
MINIGAME_WEIGHT_PULL_MAX_BONUS Legacy cap for absolute-weight pull. Regular fights now compare weight to the species average.
ReelPower Extra progress while tracking the fish.
WeightRelief Fraction of extra weight resistance removed.
Sale Extra value on sale of a qualifying fish.
WreckLuck Additional fishing luck near a shipwreck.
Capacity Extra line reserve relative to the rod's starting capacity.
Distance Bonus to maximum casting distance.
Recovery Extra speed when recovering lost line.
Luck Extra fishing luck when this effect is active.
Wait|WaitReduction Reduction to the bite wait before the combined limit applies.
Power Extra reel progress from this rod before conditional abilities.
ShallowWaitReduction Extra wait reduction at the first pier, Hut Dock and East Market Dock.
WidthBonus|CorkWidth Extra tracking arc width relative to the normal target.
StormLuck Extra luck in a thunderstorm. Takes priority over rain.
RainLuck Extra luck during rain.
StormWaitReduction Extra bite wait reduction during thunderstorms.
RainWaitReduction Extra bite wait reduction during rain.
NightLuck Extra luck during nighttime casts.
NightRecovery Extra line recovery speed at night.
LunarChance Chance to turn a normal catch Lunar at night while the effect is ready.
WaitPerStack Bite wait reduction from each active Momentum stack.
PowerPerStack Extra reel progress from each Momentum stack.
LuckPerStack Extra luck per Momentum stack.
MinimumAccuracy Share of the fight spent on target needed to earn Momentum.
StaticChance Chance to trigger Static Recovery on the first eligible empty spool.
StaticRecovery Portion of maximum line returned by Static Recovery.
GoldenChance Chance to convert a normal catch to Golden while ready.
RecoveryBonus Extra line recovery speed from the rod.
TwinHookChance Chance to award a second independent catch on an eligible blind landing with space remaining.
InstantChance Chance for a blind cast to use the short instant-bite delay.
PrismaticChance Chance to convert a normal catch to Prismatic while ready.
FractureProgress Share of catch progress that triggers the one Time Fracture check.
FractureChance Probability of Time Fracture activating at its progress threshold.
ChronotideIndexFraction Share of fish index entries needed to unlock the Chronotide purchase.
MaxWaitReduction Maximum combined wait reduction from rod, bait and lure.
MaxWeightRelief Maximum combined reduction to extra weight resistance.
FluorocarbonLuck Extra fishing luck with fluorocarbon equipped.
HeavyWeightRelief Extra weight resistance removed by heavy saltwater line.
TitaniumWeightRelief Extra weight resistance removed by titanium line.
AbyssalMutation Additional mutation roll chance multiplier from abyssal braid.
SpinnerWaitReduction Bite wait reduction from the Spinner Spoon.
JigGiantBonus Extra relative weighting of Gigantic and Colossal rolls offshore.
PopperWaitReduction Bite wait reduction for coastal casts.
PrismMutation Extra mutation roll multiplier from the crystal lure.
BonusLuck Extra fishing luck granted by this skiff hull.
BonusWait Bite wait reduction granted by this skiff hull.
BonusPower Extra reel progress granted by this skiff hull.
BonusMutation Extra mutation luck granted by this skiff hull.
BonusRecovery Extra line recovery speed granted by this skiff hull.
EngineSpeed Extra cruising speed fraction gained per Engine upgrade level.
FinderLuck Extra fishing luck fraction gained per Fish Finder upgrade level.
StabilizerControl Extra reel control fraction gained per Rod Stabilizer upgrade level.
BaitWait Bite wait reduction fraction gained per Bait Station upgrade level.
ReelRecovery Extra line recovery fraction gained per Reinforced Reel upgrade level.
StorageCapacity Extra catch capacity fraction gained per Storage upgrade level.
UnderLevelSpeedPerLevel Target spin speed fraction added per fishing level below the fish (up to UnderLevelMaxSpeedBonus).
UnderLevelMaxSpeedBonus Maximum fractional target speed increase when fighting a higher-level fish.
UnderLevelWidthShrinkPerLevel Target arc width fraction removed per fishing level below the fish (up to UnderLevelMaxWidthShrink).
UnderLevelMaxWidthShrink Maximum fractional target width shrinkage when fighting a higher-level fish.
UnderLevelDurationPerLevel Extra fight duration fraction added per fishing level below the fish (up to UnderLevelMaxDurationBonus).
UnderLevelMaxDurationBonus Maximum fractional fight duration increase when under-leveled against a higher-level fish.
UnderLevelPullPerLevel Extra off-target line loss fraction per fishing level below the fish (up to UnderLevelMaxPullBonus).
UnderLevelMaxPullBonus Maximum fractional off-target line-pull increase against a higher-level fish.
OverLevelReliefPerLevel Fractional fight relief per fishing level above the fish (up to OverLevelMaxRelief).
OverLevelMaxRelief Maximum fractional fight relief when over-leveled for the fish.
RewardCoinsPerLevel Bonus catch coin value fraction added per fish level above level 1.
RewardXPPerLevel Bonus fishing XP fraction added per fish level above level 1.
`);
add("×", `
ReelMultiplier Scales damage to shared boss health while tracking successfully.
StrengthCap Highest player strength multiplier applied to boss damage.
Mult|BiteRateMultiplier Scales bite frequency. Higher values shorten waits.
NoticeRangeMult Scales the distance at which fish can notice a lure.
CostMult Multiplies the base Bulk cost for this print upgrade.
DayBiteRate|NightBiteRate Scales bite frequency during this part of the day.
DayPopulation|NightPopulation Scales the number of visible fish during this part of the day.
WaveSizeMultiplier Scales the height of storm waves.
WaveSpeedMultiplier Scales wave movement during storms.
LUCK_MULTIPLIER Expedition multiplier for fishing luck.
RESISTANCE_MULTIPLIER Divides reel progress speed on expeditions. Higher values lengthen fights.
VALUE_MULTIPLIER Multiplies sale value for expedition fish.
WEIGHT_MULTIPLIER Multiplies catch weight during expeditions.
XP_MULTIPLIER Multiplies fishing XP for expedition catches.
COLD_FRONT_LULL_MULT Scales bite frequency during the lull.
COLD_FRONT_SURGE_MULT Scales bite frequency during the surge.
FISHING_XP_GROWTH Growth factor for the fishing XP requirement per level.
STRENGTH_XP_GROWTH Growth factor for the strength XP requirement per level.
LUCK_POTION_MULTIPLIER Scales fishing luck while a luck potion is active.
NIGHT_LUCK_MULTIPLIER Scales fishing luck at night.
TRAINING_EVENT_MULTIPLIER Scales training rewards during a training event.
TRAINING_GAMEPASS_MULTIPLIER Scales training rewards for owners of the pass.
TRAINING_MAX_MULTIPLIER Maximum combined training multiplier.
TRAINING_POTION_MULTIPLIER Scales training rewards while the potion is active.
XP_POTION_MULTIPLIER Scales fishing XP earned while the potion is active.
MutationChanceMultiplier Multiplies mutation chances before the combined cap.
SizeBias Higher values favor heavier fish and larger size rolls.
ValueMultiplier Multiplies sale value for this size category.
WeightMultiplier Multiplies the fish's normal weight for this size category.
MAX_VISUAL_SCALE Largest visual enlargement allowed for a fish model.
CommonValueMultiplier Sale multiplier recorded on Common catches.
UncommonValueMultiplier Sale multiplier recorded on Uncommon catches.
PayoutMultiplier Scales how quickly line leaves the spool during a missed target.
StormMutationMultiplier Multiplies mutation chance in a thunderstorm.
RainMutationMultiplier Multiplies mutation chance during rain.
NightMutationMultiplier Multiplies mutation chance at night.
PowerPullMultiplier Scales line pull during a Power Run.
FeintSpeedMultiplier Scales target speed during feints.
StaminaDrainMultiplier Scales stamina lost by a fish during successful tracking.
StaticWidthMultiplier Scales tracking width while Static Recovery is active.
GiantMultiplier Scales Gigantic and Colossal roll weights before the size cap.
SpeedMultiplier Scales fish target movement during Time Fracture.
ReelMultiplierFracture Scales progress gain while Time Fracture is active.
SpinnerFastWeight Multiplies selection weight for fast species in eligible fishing pools.
SpeedMultiplier Cruising speed multiplier granted by this skiff hull.
WakeSpread Wake width multiplier behind this skiff hull.
`);
add("level", `
RequiredFishingLevel|FishingLevel|MinFishingLevel Minimum fishing level required for access.
RequiredStrengthLevel Minimum strength level required to rebirth.
UnlockLevel Minimum fishing level required to purchase this skiff.
SecondSlotLevel Fishing level needed to equip a second charm.
STRENGTH_HALF_LEVEL Strength level at which half of the maximum reel bonus is earned.
FISHING_TRAINING_XP_MAX_LEVELS Number of fishing levels that can contribute to training XP.
MaxFishLevel Highest fish level cap used in level-gap fight scaling and catch rewards.
Level Upgrade stage of this cart.
`);
add("count", `
Count Amount of the quest objective required before the reward is available.
RequiredRebirths|MinRebirths|Rebirths Minimum completed rebirths required for access (outer islands unlock across Rebirths 1 to 6).
MAX_REBIRTHS Highest rebirth stage the player can reach (unlocks outer islands 1 to 6).
CardPackCount Packs granted for a qualifying boss victory.
CardsPerPack Cards drawn from each pack.
MaxBulkOpen Most packs that can be opened in one batch.
CoolerSlots Number of fish storage spaces on this cart.
RodSlots Number of saved rod setups this cart can carry.
MaxPassengers Number of passengers allowed in addition to the captain.
CatchLimit Legacy per-route fish limit; Marina.limit currently uses the equipped skiff's Capacity in Skiff fleet & upgrades (MarinaConfig) instead.
Capacity Base fish capacity per angler per trip on this skiff before Storage upgrades (round(Capacity * (1 + Storage * StorageCapacity))).
FishPerRoute Target number of swimming fish per active route.
MAX_FISH_PER_ZONE Upper population of visible swimming fish per zone.
SCHOOL_MIN_SIZE|SCHOOL_MAX_SIZE Boundary for how many fish can spawn together as a school.
BaseSlots Starting number of belt charm slots.
MaxSlots Most charms that can be equipped at once.
LeviathanSharkWins Qualifying Shark victories needed to buy Leviathan.
PackSize Bait units received per purchase. One is used on a valid cast.
MaxStacks Maximum simultaneous Momentum stacks.
StacksGained Stacks added for meeting the accuracy requirement.
StacksLost Stacks removed for landing below the accuracy requirement.
DailyUnlockStep Story step required before daily jobs become available.
`);
add("setting", `
Tier Equipment tier shown in the store. Level and rebirth gates are separate.
Difficulty Which reeling difficulty tier this boss uses. Higher tiers generally have tighter targets.
Health Shared boss hit points the group must remove before time runs out.
StartingTension Personal tension at the start of a boss fight. Running out removes the angler.
TensionGain Tension recovered each second on target in a boss fight.
TensionLoss Tension lost each second off target before line protection.
Cost Bulk required to craft a missing card of this rarity.
Scraps Bulk earned for a duplicate of this rarity.
HitWeight Relative odds of this rarity in the special hit slot.
Bulk Multiplier on the Bulk earned for a duplicate with this finish.
RainRateDesktop|RainRateMobile Rain particles emitted per second on this device class. Higher values cost more rendering time.
RainVolume|ThunderVolume Playback volume for this storm sound.
Speed Speed of the animated name effect.
Group Daily job grouping used when choosing which objectives to offer.
Number Map reference number for this point of interest.
N Raster grid resolution. Keep it aligned with the generated terrain data.
TRAINING_GAMEPASS_ID Roblox pass identifier used to verify ownership. Zero disables purchases.
STRENGTH_TAP_FADE_RATE How quickly the recent tapping bonus falls away after input stops.
STRENGTH_TAP_HALF_TPS Taps per second needed for half the maximum tapping benefit.
MINIGAME_BASE_GAIN_PER_SEC Base progress or boss damage per second before encounter modifiers. Regular fish use their fight profile.
MINIGAME_BASE_LOSS_PER_SEC Maximum base progress lost each second off target before protection.
MINIGAME_START_PROGRESS Progress already earned at the start of a fight.
MINIGAME_TARGET_PROGRESS Progress required to land a fish. Also determines the Time Fracture threshold.
MutationPayoutPerLevel Legacy payout increment. Current regular fights calculate pull from the fight profile.
BOBBER_BOB_SPEED Rate of vertical bobbing in radians per second. Higher makes the float move more frequently.
TurnRate Maximum rate at which steering rotates the skiff.
SteerResponse How quickly steering responds to a direction change.
Acceleration Speed gained each second while accelerating.
Braking Speed lost each second when slowing down.
Rate Ambient particles per second before device and distance reductions.
Width Thickness of the line beam in studs.
Glow Light emission of the line. Zero is unlit and one is fully emissive.
`);
add("lb", `
MinWeightLb Lower bound of this species' normal weight before size modifiers.
MaxWeightLb Upper bound of this species' normal weight before size modifiers.
MINIGAME_WEIGHT_PULL_START_LB|MINIGAME_WEIGHT_PULL_FULL_LB Legacy pull threshold. Regular fights now use the fish's weight relative to its species.
`);
add("°F", `
Temp Temperature of this point on the bite-rate curve.
COLD_FRONT_TEMP_DROP_F Temperature decrease during a cold front.
TEMP_FLUCTUATION_AMPLITUDE_F Size of temperature swings around the seasonal target.
`);
add("°/s", "MINIGAME_PLAYER_SPEED_DEG Rotation speed of the player's marker around the reel ring.");
add("switch", `
Enabled Enables the quest guidance system.
BlindOnly Restricts this weather bonus to casts without a selected fish.
NoImmediateRepeat Prevents the same weather condition from rolling twice in a row.
IsPerfect Gives this cast grade the perfect-cast reward.
UnlockedByDefault Makes the zone available without first earning a checkpoint unlock.
ShowWorldLabel Displays this point's label on the world map.
`);

// Huge-fish size tiers (Studio draft v789, 2026-12-17).
add("×", `
VisualScale How many times longer a fish of this size looks than a Regular one. 7 makes a Colossal seven times as long, up to the 45-stud cap.
`);
add("studs", `
MinLengthStuds Shortest a fish of this size can look, so tiny species still come out big. 12 makes every Colossal at least 12 studs long.
SIZE_MAX_LENGTH_STUDS Longest any sized-up fish can look. Big species ease toward this cap instead of growing past it.
SIZE_SOFT_CAP_STUDS Length where big fish start easing toward the cap instead of growing at full rate.
`);
add("seconds", `
LandingHold How long the fish hangs in the air above the pier before it lands. Bigger sizes hold longer so the celebration plays out.
`);
add("level", `
Celebrate Strength of the on-screen banner and sound for this size. 0 is none, 4 is the biggest.
`);
add("switch", `
CameraPullback Pulls the camera back, shakes it and plays a bigger splash when this size is landed.
Announce Tells everyone in the server in chat, and with a banner for other players, when someone lands this size.
`);

// Progression overhaul + aid-only Robux settings (Studio draft v685, 2026-12-14).
// Robux can only speed things up or smooth them out: these values never grant coins, levels, XP lumps or rebirths.
const OVERHAUL_HELP = {
 "FishingConfig STRENGTH_LEVEL_XP_KNEE_LEVEL":["level","Strength level where training XP stops growing at the early rate (+3% per level) and switches to the slower late rate. 1.45× at Lv 15."],
 "FishingConfig STRENGTH_LEVEL_XP_LATE_BONUS_PER_LEVEL":["fraction","Extra strength-training XP per Strength level above the knee level. 0.012 gives about 1.87× at Lv 50 and 2.23× at Lv 80."],
 "FishingConfig STRENGTH_LEVEL_XP_MAX_LEVEL":["level","Strength level where the training XP multiplier stops growing."],
 "FishingConfig STRENGTH_LINE_BUFFER_CAP":["fraction","Largest share of line lost during a line run that high Strength absorbs. 0.25 means a quarter of the loss at most."],
 "FishingConfig STRENGTH_LINE_BUFFER_HALF_LEVEL":["level","Strength level that gives half of the largest line buffer (12.5% at Lv 40 with a 25% cap)."],
 "FishingConfig FISHING_TRAINING_XP_LATE_BONUS_PER_LEVEL":["fraction","Extra fishing-training multiplier per Fishing level past Lv 51, where the old curve stopped. 1.50× at Lv 51, about 1.65× at Lv 80."],
 "FishingConfig FISHING_TRAINING_XP_LATE_MAX_LEVELS":["level","How many Fishing levels past Lv 51 keep adding the late bonus."],
 "FishingConfig POTION_PRICE_REBIRTH_GROWTH":["×","Potion prices multiply by this for each rebirth. 2 doubles them: the Strength potion costs 250 at Rebirth 0 and 16,000 at Rebirth 6."],
 "FishingConfig AUTO_TRAIN_TAPS_PER_SECOND":["taps/s","Tap rate the Auto-Train game pass counts as at the gym. Players who tap faster still get their own faster rate."],
 "FishingConfig TROPHY_BAIT_MAX_CHARGES":["count","Copy of Trophy Bait › Max charges made when the game starts. The game reads Max charges, so change that value instead; this one has no effect."],
 "FishingConfig TrophyBait.BasePrice":["coins","Coin price of one Trophy Bait pack at Rebirth 0."],
 "FishingConfig TrophyBait.RebirthGrowth":["×","Trophy Bait price multiplier per rebirth. 1.9 makes a pack about 117,600 coins at Rebirth 6."],
 "FishingConfig TrophyBait.ChargesPerPack":["count","Charges in one Trophy Bait pack bought with coins."],
 "FishingConfig TrophyBait.MaxCharges":["count","Most Trophy Bait charges a player can hold from coin packs."],
 "FishingConfig TrophyBait.SpeciesChance":["fraction","Chance that a blind bite in water where the target lives becomes the next Rebirth (or Paragon) fish at its required weight. Each such bite uses a charge. The player still has to land the fish."],
 "FishingConfig Paragon.BaseCoins":["coins","Coins surrendered for Paragon 1, the repeatable goal after Rebirth 6. Each Paragon after that costs Coin growth times more."],
 "FishingConfig Paragon.CoinGrowth":["×","Multiplier on the Paragon coin cost for each Paragon level (1.15 = 15% more each time)."],
 "FishingConfig Paragon.BaseFishingLevel":["level","Fishing level that Paragon requirements start from. Each Paragon level adds Fishing level per Paragon, so Paragon 1 needs Lv 102."],
 "FishingConfig Paragon.FishingLevelPerParagon":["level","Extra Fishing levels required for each Paragon level."],
 "FishingConfig Paragon.RequiredStrengthLevel":["level","Strength level needed for every Paragon."],
 "FishingConfig ParagonPerks.CoinsPer":["fraction","Permanent coin bonus per Paragon level (0.02 = +2%)."],
 "FishingConfig ParagonPerks.XPPer":["fraction","Permanent Fishing XP bonus per Paragon level (0.02 = +2%)."],
 "FishingConfig ParagonPerks.LuckPer":["fraction","Permanent luck bonus per Paragon level (0.01 = +1%)."],
 "FishingConfig ParagonPerks.MaxLevels":["level","How many Paragon levels count toward the perks. Players can keep going past it without more bonus."],
 "FishingConfig FishingMilestones.Every":["level","Fishing levels between milestone bonuses. 10 gives a milestone at Lv 10, 20, 30 and so on."],
 "FishingConfig FishingMilestones.MaxMilestones":["count","Most milestones that count. 15 milestones every 10 levels stops at Lv 150."],
 "FishingConfig FishingMilestones.LuckPerMilestone":["fraction","Luck added for each milestone reached (0.015 = +1.5%)."],
 "FishingConfig FishingMilestones.XPPerMilestone":["fraction","Fishing XP bonus added for each milestone reached (0.01 = +1%)."],
 "MonetizationConfig MAX_PROCESSED_RECEIPTS":["count","How many recent Robux purchase IDs each player's save remembers, so a purchase Roblox sends again isn't granted twice. Very low values (0 to 5) can let the same purchase pay out again. 100 is safe."],
 "MonetizationConfig GamePasses.MasterAngler.XPMultiplier":["×","Fishing XP multiplier for Master Angler owners (2 = double). Stacks with potions and events."],
 "MonetizationConfig GamePasses.AnglersVIP.ExtraCartRodSlots":["count","Extra fishing-cart rod slots for Angler's VIP owners. VIP also allows shopping and selling from anywhere before Rebirth 2."],
 "MonetizationConfig Products.ServerBoost.DurationSeconds":["seconds","How long one Server Luck & XP Event lasts for everyone in the server (900 = 15 minutes). Buying again adds time."],
 "MonetizationConfig Products.ServerBoost.Luck":["×","Luck multiplier for everyone in the server during the event."],
 "MonetizationConfig Products.ServerBoost.XP":["×","Fishing XP multiplier for everyone in the server during the event."],
 "MonetizationConfig Products.ServerBoost.MaxStackSeconds":["seconds","Most event time that can be stacked by buying again (3600 = 1 hour)."],
 "MonetizationConfig Products.TrophyBaitPack.Charges":["count","Trophy Bait charges one Robux pack adds. A save holds at most 999."],
 "MonetizationConfig Products.PotionBundle.SecondsEach":["seconds","Time added to each of the three potions (Strength, XP and Luck) per bundle (1200 = 20 minutes). Capped by the potion stack limit."],
 "MonetizationConfig Products.SharkLure.DelaySeconds":["seconds","Seconds until the Breakwater Shark appears after a Shark Lure. If a shark fight is on, the lure waits until it ends."],
};
function overhaulHelp(mod,p,k){
 const exact=OVERHAUL_HELP[mod+" "+p];
 if(exact)return exact;
 if(mod==="MonetizationConfig"&&k==="Id")return ["Roblox ID",(p.startsWith("GamePasses")?"Game pass":"Developer product")+" ID from Creator Hub. 0 means it isn't for sale and the shop shows Coming soon. Put the real ID here, then Publish to game, to start selling it."];
 if(mod==="FishingConfig"&&/^RebirthPerks\[\d+\]\./.test(p)){
  const what={Coins:"coin sale bonus",XP:"Fishing XP bonus",Luck:"luck bonus"}[k]||"bonus";
  return ["fraction","Permanent "+what+" this rebirth adds (0.03 = +3%). Every rebirth reached adds its own, so Rebirth 6 totals about +25% coins, +22% XP and +18% luck."];
 }
 if(mod==="FishingConfig"&&/^Paragon\.FishCycle\[/.test(p))return ["rebirth #","Which Rebirth fish requirement (1 to 6) each Paragon level asks for, repeating in this order. 6 is the Rebirth 6 fish (Wahoo 35 lb+)."];
 return null;
}
function lookup(mod,p,tip) {
 const k=p.split(".").pop(), match=(unit,text)=>({unit,text});
 if(tip) return match(({TargetSpeedDeg:"°/s",TargetArcWidthDeg:"°",AccelerationDeg:"°/s²",MinTurnInterval:"seconds",MaxTurnInterval:"seconds"})[k]||(fields[k]&&fields[k].unit)||"setting",tip);
 const overhaul=overhaulHelp(mod,p,k);
 if(overhaul)return match(overhaul[0],overhaul[1]);
 if(mod==="FishingConfig"&&p==="LevelScaling.Enabled")return match("switch","Scales fight difficulty from (FishLevel - FishingLevel) and boosts catch coins/XP with FishLevel.");
 if(mod==="IslandFogConfig"&&(k==="X"||k==="Z"))return match("studs","World "+k+" coordinate of this island's fog and render circle center. Updates live in-game.");
 if(mod==="CharacterConfig")return match("coins","Purchase price for this wardrobe item. Zero makes it free.");
 if(p.includes(".Views."))return match("switch","Show this location on the "+k+" map.");
 if(p.includes("SeasonMultipliers"))return match("×","Scales this species' selection weight in "+k+". Zero removes it for that season.");
 if(p.startsWith("LevelBands."))return match("level",p.endsWith("[1]")?"Lowest fish level rolled in this area.":"Highest fish level rolled in this area.");
 if(p.startsWith("RarityExponents."))return match("exponent","Selection weight scales by luck raised to this power. Zero ignores luck.");
 if(p.startsWith("RarityModifierBias."))return match("bias","Higher values favor valuable mutations and larger size rolls for this rarity.");
 if(p.startsWith("MutationDifficulty."))return match("tier","Fallback tier for this mutation. Regular fights use species fight tiers and a separate mutation bonus.");
 if(p.startsWith("SeasonTargetTempsF"))return match("°F","Target water temperature for this season, before fluctuations and cold fronts.");
 if(p.startsWith("PackBundles["))return match("packs","Number of packs in this purchase option.");
 if(p.startsWith("PackBundleDiscount["))return match("fraction","Fraction removed from the total cost when buying this many packs.");
 if(p.startsWith("PierMilestones["))return match("catches","Total catches needed for this Pier Pack milestone.");
 if(p.includes("ReserveByReel"))return fields.Reserve;
 if(p.startsWith("RebirthRequirements")&&k==="Coins")return match("coins","Currency required to rebirth at this stage.");
 if(p.startsWith("RebirthRequirements")&&k==="MinWeightLb")return match("lb","Minimum catch weight needed for this rebirth. Zero removes the weight requirement.");
 if(p.startsWith("CastSpeeds")&&k==="LuckBonus")return match("×","Luck multiplier for a perfect cast at this sweep speed.");
 if(p.startsWith("CastMeterZones")&&k==="Power")return match("fraction","Fraction of the rod's available distance reached with this cast grade.");
 if(p.includes("chronotide.ReelMultiplier"))return fields.ReelMultiplierFracture;
 if(p.includes("midas.ValueMultiplier"))return match("×","Sale value multiplier permanently applied to eligible catches when landed.");
 if(k==="Radius")return match("studs",mod==="IslandFogConfig"?"Distance from this island's (X, Z) center where the island starts rendering as you approach. Updates live in-game and overrides Clearance for this island.":mod==="SkiffConfig"?"Distance from the buoy center counted as the route's fishing area.":"Distance from the quest destination that counts toward this objective.");
 if(mod==="IslandFogConfig"&&k==="EmitterRate")return match("particles/s","Particles emitted per second by each active fog bank.");
 if(mod==="MarinaConfig"&&p.startsWith("UpgradePrices"))return match("coins","Coin cost for this skiff upgrade tier.");
 if(k==="Weight"&&mod==="TradingCards")return match("weight","Relative odds of this rarity in normal card slots. The last slot uses Hit Weight.");
 if(k==="Bulk"&&mod==="TradingCards")return match("×",fields.Bulk.text);
 if(k==="TurnRate")return match("rad/s",fields.TurnRate.text);
 if(k==="Weight")return match("weight",mod==="FishConfig"&&p.includes("deep_water")?"Relative selection weight. The end pier uses a separate fixed roll for Legendary fish.":"Relative likelihood in this pool. Doubling this weight doubles its odds relative to any unchanged entry.");
 if(k==="Multiplier")return match("×",p.startsWith("Ambient")?"Luck applied to a catch from a visible fish with this tag.":"Sale value multiplier for a fish carrying this mutation.");
 if(k==="Bonus"){
  const stat=({sea_glass:"luck",mini_anchor:"reel power",brass_compass:"sale value",coral_token:"luck",lead_sinker:"weight relief",golden_hook:"sale value",starfish:"luck",shark_tooth:"reel power",jade_frog:"luck",sunken_compass:"reel power"})[p.split(".")[1]]||"the charm stat";
  return match("fraction","Bonus to "+stat+" from this charm before the combined cap.");
 }
 if(mod==="BeltCharms"&&p.startsWith("StatCaps"))return match("fraction","Maximum combined "+k.replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase()+" bonus from all equipped charms.");
 if(mod==="WeatherConfig"&&k.endsWith("CastDistance"))return match("studs","Cast distance "+(k.startsWith("Min")?"floor":"limit")+" for this weather modifier to apply.");
 if(k==="Min"||k==="Max"){
  const bound=k==="Min"?"Lower":"Upper";
  if(p.startsWith("CastMeter"))return match("fraction",bound+" boundary of this cast grade on the meter.");
  if(p.includes("RarityDistance"))return match("studs",bound+" distance boundary for visible fish of this rarity.");
  const what=({FirstStormDelay:"delay until the first storm",CalmSeconds:"calm period between storms",StormSeconds:"duration of a storm"})[p.split(".")[0]] || (p.includes("Interval")?"interval between these effects":"duration of this weather condition");
  return match("seconds",bound+" bound for the "+what+".");
 }
 if(mod==="RodEffectsConfig"){
  if(p==="Packs.starfall.Price")return match("banknotes","Price for one Starfall Essence. Missed casts keep the bait.");
  if(p.startsWith("Astral.Locations."))return match("toggle","Allow Starfall Essence in this water. Disabled waters reject the hook without spending bait.");
  const offering={
   Enabled:["toggle","Enable Starfall Essence purchases and encounters."],
   Chance:["fraction","Astral chance per valid hook. 1 guarantees an encounter. A failed roll spends one bait and keeps the original fight."],
   MinimumLevel:["level","Minimum fishing level to buy or use Starfall Essence."],
   Size:["studs","Astral Oarfish length during the entrance (6–35)."],
   Duration:["seconds","Length of the skippable Astral scene (3–20)."],
   Range:["studs","Distance from the hook where others see Astral effects (0–400). Only the angler gets the camera."],
   Cooldown:["seconds","Wait after triggering Starfall Essence before another activation. 0 allows consecutive hooks."],
   Difficulty:["multiplier","Divide Oarfish reel progress speed by this value (0.25–4). 2 halves progress speed."],
   Reward:["multiplier","Multiply Astral Oarfish base sale value and fishing XP for this encounter (0–10)."]
  };
  if(p.startsWith("Astral.")&&offering[k])return match(...offering[k]);
 }
 if(mod==="RodEffectsConfig"&&k.endsWith("Cooldown"))return match("seconds","Wait after a successful activation before this ability can trigger again. Switching rods does not reset it.");
 if(p.startsWith("Packs.")&&mod==="RodEffectsConfig"&&k!=="Price"){
  const target=({worms:"in shallow water",shrimp:"on any cast",squid:"at night or offshore",chum:"on blind casts",roe:"on any cast",minnow:"in rain or thunderstorms"})[p.split(".")[1]];
  if(target)return match("fraction",(k==="Luck"?"Extra luck ":"Bite wait reduction ")+target+".");
 }
 return fields[k]||null;
}
return lookup;
})();

// The reporter sends numeric spawn slots, not species IDs. Preserve the numeric
// path for writes and use this Studio snapshot only as a labeled reference.
const spawnRoster = {
  "deep_water": [
    "large_bluefish",
    "little_tunny",
    "king_mackerel",
    "barracuda",
    "tarpon",
    "large_cobia",
    "blackfin_tuna",
    "sailfish"
  ],
  "expedition": [
    "vermilion_snapper",
    "red_snapper",
    "mahi_mahi",
    "greater_amberjack",
    "gag_grouper",
    "wahoo",
    "yellowfin_tuna",
    "sailfish",
    "blue_marlin",
    {"id":"glass_squid","weight":2},
    {"id":"giant_squid","weight":0.35}
  ],
  "home": [
    "whiting",
    "pinfish",
    "pigfish",
    "striped_mullet",
    "redfish"
  ],
  "hut_dock": [
    "atlantic_croaker",
    "pinfish",
    "spotted_seatrout",
    {"id":"bay_squid","weight":13}
  ],
  "isle_lantern1": [
    "striped_mullet",
    "mangrove_snapper",
    "snook",
    "juvenile_tarpon",
    "ladyfish",
    "tarpon",
    {"id":"mudskipper","weight":18},
    {"id":"archerfish","weight":11},
    {"id":"four_eyed_fish","weight":11},
    {"id":"bonnethead_shark","weight":11},
    {"id":"mangrove_killifish","weight":6},
    {"id":"barramundi","weight":6},
    {"id":"lemon_shark","weight":6},
    {"id":"alligator_gar","weight":2.5},
    {"id":"goliath_grouper","weight":2.5},
    {"id":"smalltooth_sawfish","weight":0.8}
  ],
  "isle_lantern1_beach": [
    {"id":"striped_mullet","weight":25},
    {"id":"mangrove_snapper","weight":24},
    {"id":"juvenile_tarpon","weight":17},
    {"id":"mudskipper","weight":18},
    {"id":"archerfish","weight":11},
    {"id":"four_eyed_fish","weight":11},
    {"id":"ladyfish","weight":10},
    {"id":"mangrove_killifish","weight":6},
    {"id":"alligator_gar","weight":2.5},
    {"id":"smalltooth_sawfish","weight":0.8}
  ],
  "isle_lantern1_pier": [
    {"id":"striped_mullet","weight":25},
    {"id":"snook","weight":23},
    {"id":"juvenile_tarpon","weight":17},
    {"id":"ladyfish","weight":10},
    {"id":"bonnethead_shark","weight":11},
    {"id":"barramundi","weight":6},
    {"id":"lemon_shark","weight":6},
    {"id":"goliath_grouper","weight":2.5},
    {"id":"tarpon","weight":1}
  ],
  "isle_lantern5": [
    "mahi_mahi",
    "wahoo",
    "yellowfin_tuna",
    "almaco_jack",
    "blackfin_tuna",
    "sailfish",
    "astral_oarfish",
    {"id":"celestial_squid","weight":0.45},
    {"id":"lanternfish","weight":18},
    {"id":"silver_hatchetfish","weight":18},
    {"id":"starry_flounder","weight":18},
    {"id":"northern_stargazer","weight":11},
    {"id":"starry_moray","weight":11},
    {"id":"comet","weight":11},
    {"id":"black_dragonfish","weight":6},
    {"id":"opah","weight":6},
    {"id":"ocean_sunfish","weight":2.5},
    {"id":"barreleye","weight":0.8},
    {"id":"giant_oarfish","weight":0.8},
    {"id":"coelacanth","weight":0.35}
  ],
  "isle_lantern5_beach": [
    {"id":"lanternfish","weight":18},
    {"id":"silver_hatchetfish","weight":18},
    {"id":"starry_flounder","weight":18},
    {"id":"northern_stargazer","weight":11},
    {"id":"starry_moray","weight":11},
    {"id":"comet","weight":11},
    {"id":"black_dragonfish","weight":6},
    {"id":"barreleye","weight":0.8},
    {"id":"coelacanth","weight":0.35}
  ],
  "isle_lantern5_pier": [
    {"id":"mahi_mahi","weight":28},
    {"id":"wahoo","weight":24},
    {"id":"yellowfin_tuna","weight":22},
    {"id":"almaco_jack","weight":18},
    {"id":"blackfin_tuna","weight":7},
    {"id":"opah","weight":6},
    {"id":"ocean_sunfish","weight":2.5},
    {"id":"sailfish","weight":1},
    {"id":"giant_oarfish","weight":0.8},
    {"id":"astral_oarfish","weight":0.5},
    {"id":"celestial_squid","weight":0.45}
  ],
  "isle_reef0": [
    "sergeant_major",
    "florida_pompano",
    "mangrove_snapper",
    "bonefish",
    "red_snapper",
    {"id":"blue_tang","weight":18},
    {"id":"yellow_tang","weight":18},
    {"id":"ocellaris_clownfish","weight":18},
    {"id":"stoplight_parrotfish","weight":11},
    {"id":"moorish_idol","weight":11},
    {"id":"queen_angelfish","weight":11},
    {"id":"mandarinfish","weight":6},
    {"id":"clarion_angelfish","weight":6},
    {"id":"giant_trevally","weight":6},
    {"id":"humphead_wrasse","weight":2.5},
    {"id":"peppermint_angelfish","weight":0.35},
    {"id":"whale_shark","weight":0.8},
    {"id":"reef_manta_ray","weight":2.5}
  ],
  "isle_reef0_beach": [
    {"id":"sergeant_major","weight":28},
    {"id":"florida_pompano","weight":22},
    {"id":"mangrove_snapper","weight":20},
    {"id":"blue_tang","weight":18},
    {"id":"yellow_tang","weight":18},
    {"id":"ocellaris_clownfish","weight":18},
    {"id":"stoplight_parrotfish","weight":11},
    {"id":"moorish_idol","weight":11},
    {"id":"queen_angelfish","weight":11},
    {"id":"mandarinfish","weight":6},
    {"id":"clarion_angelfish","weight":6},
    {"id":"peppermint_angelfish","weight":0.35}
  ],
  "isle_reef0_pier": [
    {"id":"sergeant_major","weight":28},
    {"id":"florida_pompano","weight":22},
    {"id":"bonefish","weight":16},
    {"id":"red_snapper","weight":14},
    {"id":"giant_trevally","weight":6},
    {"id":"humphead_wrasse","weight":2.5},
    {"id":"reef_manta_ray","weight":2.5},
    {"id":"whale_shark","weight":0.8}
  ],
  "isle_reef3": [
    "tautog",
    "black_drum",
    "sheepshead",
    "blue_runner",
    "almaco_jack",
    {"id":"capelin","weight":18},
    {"id":"pacific_herring","weight":18},
    {"id":"arctic_cod","weight":18},
    {"id":"pollock","weight":18},
    {"id":"shorthorn_sculpin","weight":18},
    {"id":"atlantic_cod","weight":11},
    {"id":"arctic_char","weight":11},
    {"id":"lumpfish","weight":11},
    {"id":"atlantic_wolffish","weight":6},
    {"id":"atlantic_halibut","weight":6},
    {"id":"antarctic_icefish","weight":2.5},
    {"id":"antarctic_toothfish","weight":2.5},
    {"id":"greenland_shark","weight":0.8}
  ],
  "isle_reef3_beach": [
    {"id":"tautog","weight":32},
    {"id":"black_drum","weight":22},
    {"id":"sheepshead","weight":20},
    {"id":"capelin","weight":18},
    {"id":"pacific_herring","weight":18},
    {"id":"arctic_cod","weight":18},
    {"id":"shorthorn_sculpin","weight":18},
    {"id":"lumpfish","weight":11},
    {"id":"arctic_char","weight":11},
    {"id":"antarctic_icefish","weight":2.5}
  ],
  "isle_reef3_pier": [
    {"id":"tautog","weight":32},
    {"id":"pollock","weight":18},
    {"id":"blue_runner","weight":16},
    {"id":"atlantic_cod","weight":11},
    {"id":"almaco_jack","weight":10},
    {"id":"atlantic_wolffish","weight":6},
    {"id":"atlantic_halibut","weight":6},
    {"id":"antarctic_toothfish","weight":2.5},
    {"id":"greenland_shark","weight":0.8}
  ],
  "isle_wreck2": [
    "gray_triggerfish",
    "sheepshead",
    "barracuda",
    "cobia",
    "almaco_jack",
    {"id":"french_grunt","weight":18},
    {"id":"black_sea_bass","weight":18},
    {"id":"atlantic_spadefish","weight":18},
    {"id":"porkfish","weight":18},
    {"id":"green_moray","weight":11},
    {"id":"conger_eel","weight":11},
    {"id":"wreckfish","weight":6},
    {"id":"sand_tiger_shark","weight":6},
    {"id":"warsaw_grouper","weight":2.5},
    {"id":"bluntnose_sixgill_shark","weight":0.8},
    {"id":"frilled_shark","weight":0.35}
  ],
  "isle_wreck2_beach": [
    {"id":"gray_triggerfish","weight":28},
    {"id":"sheepshead","weight":24},
    {"id":"french_grunt","weight":18},
    {"id":"porkfish","weight":18},
    {"id":"black_sea_bass","weight":18},
    {"id":"atlantic_spadefish","weight":18},
    {"id":"green_moray","weight":11},
    {"id":"conger_eel","weight":11}
  ],
  "isle_wreck2_pier": [
    {"id":"gray_triggerfish","weight":28},
    {"id":"black_sea_bass","weight":18},
    {"id":"barracuda","weight":22},
    {"id":"cobia","weight":18},
    {"id":"conger_eel","weight":11},
    {"id":"almaco_jack","weight":8},
    {"id":"wreckfish","weight":6},
    {"id":"sand_tiger_shark","weight":6},
    {"id":"warsaw_grouper","weight":2.5},
    {"id":"bluntnose_sixgill_shark","weight":0.8},
    {"id":"frilled_shark","weight":0.35}
  ],
  "isle_wreck4": [
    "red_snapper",
    "barracuda",
    "mahi_mahi",
    "blackfin_tuna",
    "wahoo",
    {"id":"red_lionfish","weight":18},
    {"id":"soldierfish","weight":18},
    {"id":"bigeye","weight":18},
    {"id":"flame_angelfish","weight":11},
    {"id":"flame_hawkfish","weight":11},
    {"id":"firefish_goby","weight":11},
    {"id":"scorpionfish","weight":11},
    {"id":"stonefish","weight":6},
    {"id":"scalloped_hammerhead","weight":2.5},
    {"id":"black_marlin","weight":0.8}
  ],
  "isle_wreck4_beach": [
    {"id":"red_snapper","weight":30},
    {"id":"red_lionfish","weight":18},
    {"id":"soldierfish","weight":18},
    {"id":"bigeye","weight":18},
    {"id":"flame_angelfish","weight":11},
    {"id":"flame_hawkfish","weight":11},
    {"id":"firefish_goby","weight":11},
    {"id":"scorpionfish","weight":11},
    {"id":"stonefish","weight":6}
  ],
  "isle_wreck4_pier": [
    {"id":"red_snapper","weight":30},
    {"id":"bigeye","weight":18},
    {"id":"barracuda","weight":23},
    {"id":"mahi_mahi","weight":22},
    {"id":"blackfin_tuna","weight":15},
    {"id":"wahoo","weight":10},
    {"id":"scalloped_hammerhead","weight":2.5},
    {"id":"black_marlin","weight":0.8}
  ],
  "market_dock": [
    "pinfish",
    "pigfish",
    "whiting",
    "striped_mullet",
    "juvenile_tarpon"
  ],
  "mid_pier": [
    "blue_runner",
    "ladyfish",
    "atlantic_croaker",
    "spanish_mackerel",
    "sheepshead",
    "spotted_seatrout",
    "large_redfish"
  ],
  "ocean_coast": [
    "pinfish",
    "blue_runner",
    "whiting",
    "florida_pompano",
    "ladyfish"
  ],
  "ocean_deep": [
    "mahi_mahi",
    "wahoo",
    "blackfin_tuna",
    "yellowfin_tuna",
    "almaco_jack",
    "sailfish"
  ],
  "ocean_open": [
    "blue_runner",
    "florida_pompano",
    "gray_triggerfish",
    "cobia",
    "barracuda",
    "blackfin_tuna"
  ],
  "outer_pier": [
    "bluefish",
    "spanish_mackerel",
    "blue_runner",
    "little_tunny",
    "jack_crevalle",
    "king_mackerel",
    "cobia"
  ],
  "shallow_pier": [
    "whiting",
    "pinfish",
    "pigfish",
    "florida_pompano",
    "black_drum",
    "redfish",
    {"id":"longfin_squid","weight":8}
  ],
  "skiff_bluewater": [
    "mahi_mahi",
    "wahoo",
    "yellowfin_tuna",
    "almaco_jack",
    {"id":"humboldt_squid","weight":3}
  ],
  "skiff_canopy": [
    "piranha",
    "peacock_bass",
    "discus",
    "mangrove_snapper",
    "snook",
    "juvenile_tarpon",
    "ladyfish",
    "arowana",
    "electric_eel",
    "tarpon",
    "arapaima"
  ],
  "skiff_canopy_beach": [
    {"id":"piranha","weight":22},
    {"id":"peacock_bass","weight":16},
    {"id":"discus","weight":13},
    {"id":"mangrove_snapper","weight":14},
    {"id":"arowana","weight":7},
    {"id":"electric_eel","weight":2.5},
    {"id":"arapaima","weight":0.8}
  ],
  "skiff_canopy_pier": [
    {"id":"mangrove_snapper","weight":14},
    {"id":"snook","weight":10},
    {"id":"juvenile_tarpon","weight":8},
    {"id":"ladyfish","weight":6},
    {"id":"tarpon","weight":1}
  ],
  "skiff_kelp": [
    "sheepshead",
    "black_drum",
    "red_snapper",
    "tautog"
  ],
  "skiff_lantern": [
    "striped_mullet",
    "spotted_seatrout",
    "snook",
    "bonefish",
    {"id":"firefly_squid","weight":4}
  ],
  "skiff_reef": [
    "pinfish",
    "blue_runner",
    "florida_pompano",
    "sergeant_major",
    {"id":"reef_squid","weight":9}
  ],
  "skiff_wreck": [
    "gray_triggerfish",
    "barracuda",
    "cobia",
    "blackfin_tuna"
  ],
  "southeast_jetties": [
    "sheepshead",
    "black_drum",
    "mangrove_snapper",
    "snook",
    {"id":"arrow_squid","weight":4}
  ]
};
