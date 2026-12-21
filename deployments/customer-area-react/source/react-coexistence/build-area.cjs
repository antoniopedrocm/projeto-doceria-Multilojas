const fs=require('node:fs');
const path=require('node:path');

function loadExisting(name) {
  if (!process.env.DOCERIA_PROD_CHECKOUT) throw Error('Set DOCERIA_PROD_CHECKOUT to the official local checkout.');
  return require(path.join(path.resolve(process.env.DOCERIA_PROD_CHECKOUT),'crm','node_modules',name));
}

async function buildArea(output) {
  const webpack=loadExisting('webpack');
  const deps=path.join(path.resolve(process.env.DOCERIA_PROD_CHECKOUT),'crm','node_modules');
  const local=(name)=>path.join(__dirname,name);
  const opts={
    mode:'production',devtool:false,target:'web',cache:false,
    entry:local('area-entry.jsx'),
    output:{path:output,filename:'customer-shell.js',library:{type:'var',name:'DoceriaCustomerArea'}},
    resolve:{modules:[deps],alias:{'./customerRuntime$':local('isolated-runtime.js')}},
    module:{rules:[
      {test:/\.(?:jsx?|mjs)$/,exclude:/node_modules/,use:{
        loader:path.join(deps,'babel-loader'),
        options:{babelrc:false,configFile:false,presets:[[path.join(deps,'@babel/preset-react'),{runtime:'classic'}]]},
      }},
      {test:/\.css$/,use:[path.join(deps,'style-loader'),path.join(deps,'css-loader')]},
    ]},
    performance:{hints:false},
  };
  const compiler=webpack(opts);
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>{
    compiler.close((closeError)=>{
      if (error || closeError) reject(error||closeError);
      else if (stats.hasErrors()) reject(Error(stats.toString({all:false,errors:true,errorDetails:true})));
      else resolve();
    });
  }));
  if (!fs.existsSync(path.join(output,'customer-shell.js'))) throw Error('Area bundle missing.');
}
module.exports={buildArea,loadExisting};
