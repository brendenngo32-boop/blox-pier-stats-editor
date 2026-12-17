-- Run read-only through Studio MCP, varying FIRST and LAST in batches of two.
local FIRST,LAST=1,2
assert(game.PlaceId==97273738239890 and not game:GetService("RunService"):IsRunning())
local models=game.ReplicatedStorage.Shared.Assets.FishModels:GetChildren()
table.sort(models,function(a,b) return a.Name<b.Name end)
local out={}
for i=FIRST,LAST do
 local m=models[i] local parts={} local pivot=m:GetPivot()
 for _,p in m:GetDescendants() do
  if p:IsA("BasePart") then
   table.insert(parts,{p.Name,p.ClassName,p.Color:ToHex(),p.Transparency,p.Material.Name,p.Size.X,p.Size.Y,p.Size.Z,p:IsA("MeshPart") and p.MeshId or "",(pivot:ToObjectSpace(p.CFrame)):GetComponents()})
  end
 end
 out[m.Name]=parts
end
return game.HttpService:JSONEncode(out)