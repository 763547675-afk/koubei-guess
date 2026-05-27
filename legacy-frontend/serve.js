const http=require('http'),fs=require('fs'),path=require('path');
const dir='C:\\Users\\af\\Desktop\\A1';
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg'};
http.createServer((req,res)=>{
    let f=path.join(dir,req.url==='/'?'player.html':req.url);
    fs.readFile(f,(err,data)=>{
        if(err){res.writeHead(404);res.end('Not found');return;}
        let ext=path.extname(f);
        res.writeHead(200,{'Content-Type':mime[ext]||'text/plain','Access-Control-Allow-Origin':'*'});
        res.end(data);
    });
}).listen(3456,()=>console.log('http://localhost:3456'));
