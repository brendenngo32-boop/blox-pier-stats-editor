-- Run read-only through Studio MCP, varying FIRST and LAST in batches of two.
-- Paste SPECIES=true into the first call to get the species stats too.
local FIRST,LAST,SPECIES=1,2,false
assert(game.PlaceId==97273738239890 and not game:GetService("RunService"):IsRunning())
local shared=game.ReplicatedStorage.Shared
if SPECIES then
 local out={}
 for id,s in require(shared.Config.FishConfig).Species do
  out[id]={name=s.DisplayName,rarity=s.Rarity,minLb=s.MinWeightLb,maxLb=s.MaxWeightLb,coins=s.BaseCoins,xp=s.BaseXP,tier=s.FightTier}
 end
 return game.HttpService:JSONEncode(out)
end
local models=shared.Assets.FishModels:GetChildren()
table.sort(models,function(a,b) return a.Name<b.Name end)
local out={}
for i=FIRST,LAST do
 local m=models[i] local parts={} local pivot=m:GetPivot()
 for _,p in m:GetDescendants() do
  if p:IsA("BasePart") then
   local joint=p:GetAttribute("SwimJoint")
   table.insert(parts,{p.Name,p.ClassName,p.Color:ToHex(),p.Transparency,joint and {joint.X,joint.Y,joint.Z} or false,p.Size.X,p.Size.Y,p.Size.Z,(pivot:ToObjectSpace(p.CFrame)):GetComponents()})
  end
 end
 out[m.Name]=parts
end
return game.HttpService:JSONEncode(out)
