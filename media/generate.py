"""CPU-only, fixed-model generation subprocess with parent-enforced deadline."""
import json, os, resource, sys, time
from pathlib import Path
import torch
from diffusers import Flux2KleinPipeline, SanaSprintPipeline, WanPipeline, AutoencoderKLWan

folder=Path(sys.argv[1])
job=json.loads((folder/'job.json').read_text())
torch.set_num_threads(int(os.environ.get('MODEL_THREADS','24')))
torch.set_num_interop_threads(2)
start=time.monotonic()
kwargs=dict(torch_dtype=torch.bfloat16, local_files_only=True, use_safetensors=True)
model='/data/model'
if job['model']=='heatwave':
    pipe=Flux2KleinPipeline.from_pretrained(model,**kwargs).to('cpu')
elif job['model']=='duststorm':
    pipe=SanaSprintPipeline.from_pretrained(model,**kwargs).to('cpu')
else:
    vae=AutoencoderKLWan.from_pretrained(model,subfolder='vae',torch_dtype=torch.float32,local_files_only=True,use_safetensors=True)
    pipe=WanPipeline.from_pretrained(model,vae=vae,**kwargs).to('cpu')
load=time.monotonic()-start
generator=torch.Generator(device='cpu').manual_seed(job['seed'])
params=dict(prompt=job['prompt'],generator=generator)
if job['model']=='heatwave':
    params.update(height=512,width=512,num_inference_steps=4,guidance_scale=1.0)
elif job['model']=='duststorm':
    params.update(height=1024,width=1024,num_inference_steps=2)
else:
    params.update(height=256 if job['profile']=='diagnostic' else 480,width=256 if job['profile']=='diagnostic' else 832,num_frames=17 if job['profile']=='diagnostic' else 81,num_inference_steps=8 if job['profile']=='diagnostic' else 50,guidance_scale=5.0)
    pipe.vae.enable_tiling()
with torch.inference_mode():
    output=pipe(**params)
if job['model']=='riptide':
    from diffusers.utils import export_to_video
    from PIL import Image
    frames=output.frames[0]
    export_to_video(frames,str(folder/'video.mp4'),fps=15)
    selected=[Image.fromarray((frames[i]*255).clip(0,255).astype('uint8')) for i in [0,len(frames)//2,len(frames)-1]]
    sheet=Image.new('RGB',(selected[0].width*3,selected[0].height))
    for i,im in enumerate(selected):sheet.paste(im,(im.width*i,0))
    sheet.save(folder/'contact.png')
else:
    output.images[0].save(folder/'image.png')
params.pop('generator')
result={'parameters':params,'loadSeconds':round(load,3),'totalSeconds':round(time.monotonic()-start,3),'peakRssGB':round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024/1e9,3),'device':'cpu','dtype':'bfloat16','qualityReviewed':False}
(folder/'result.json').write_text(json.dumps(result))
