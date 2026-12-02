// Combined development client only. Static players already receive these images through their verified release.
export async function withBuiltInGallery(library){
  const root=new URL(import.meta.env.BASE_URL+'assets/cartoon-gallery/',document.baseURI);
  const response=await fetch(new URL('catalog.json',root));
  if(!response.ok)throw Error('无法读取本地图鉴素材目录。');
  const catalog=await response.json(),assets={...library.assets};
  const byId=new Map(catalog.animals.map(row=>[row.animalId,row]));
  const animals=library.animals.map(animal=>{
    const art=byId.get(animal.animalId);
    if(!art)return animal;
    for(const role of ['collection','silhouette']){
      const entry=art.assets[role];
      assets[entry.sha256]={dataUrl:new URL(entry.path,root).href};
    }
    return {...animal,galleryArt:catalog.version,galleryCaption:art.caption,image:art.assets.collection.sha256,silhouette:{mode:'asset',assetId:art.assets.silhouette.sha256}};
  });
  return {...library,animals,assets};
}
