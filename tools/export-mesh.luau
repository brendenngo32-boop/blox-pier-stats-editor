-- Run once per textured MeshPart. Set name to its exact Studio name.
assert(game.PlaceId==97273738239890)
local name="Body"
local p=game.ReplicatedStorage.Shared.Assets.FishModels.astral_oarfish:FindFirstChild(name)
local svc=game:GetService("AssetService")
local m=svc:CreateEditableMeshAsync(p.MeshContent)
local im=svc:CreateEditableImageAsync(p.TextureContent)
local pixels=im:ReadPixelsBuffer(Vector2.zero,im.Size)
local colors,points,faces,seen={},{},{},{}
for _,face in m:GetFaces() do
 for _,i in m:GetFaceVertices(face) do
  local v=m:GetPosition(i)
  if not seen[v] then table.insert(points,{v.X,v.Y,v.Z}) seen[v]=#points end
  table.insert(faces,seen[v]-1)
 end
 local uv=Vector2.zero
 for _,id in m:GetFaceUVs(face) do uv+=m:GetUV(id)/3 end
 local index=(math.floor(uv.X%1*im.Size.X)+math.floor(uv.Y%1*im.Size.Y)*im.Size.X)*4
 table.insert(colors,string.format("%02x%02x%02x",buffer.readu8(pixels,index),buffer.readu8(pixels,index+1),buffer.readu8(pixels,index+2)))
end
im:Destroy() m:Destroy()
return game.HttpService:JSONEncode({points,faces,colors})