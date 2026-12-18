# Recálculo de replay de endereço legado

Escopo seletivo: addClientAddress. Base nominal addclientaddress-00019-dap, ZIP da geração 1787268999727092, SHA-256 ae3cd1f2c091c23357650192ca13536693f38780d3daf4164c96e350a1184445. Fonte index.js verificada; patch altera somente o handler homologado e mantém 20 instâncias. O teste focal prova replay depois da materialização do ID, retry transacional, endereço adicional e resposta legada sem expor os campos privados do registro.

Aplicar legacy-address-dedupe.patch sobre a fonte nomeada recuperada no projeto ana-guimaraes. O teste espera firebase/functions/index.js no diretório de estágio. Publicar manualmente somente functions:addClientAddress com Firebase, mantendo a configuração fiscal e o limite. O rollback é a revisão anterior nominal. Este recorte não habilita edições da Área React nem altera o PUT legado de lista inteira.
