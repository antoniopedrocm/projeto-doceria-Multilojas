# Compatibilidade dos endereços legados

Publicação seletiva Firebase PROD das duas Functions. O delta é construído sobre as respectivas gerações efetivamente publicadas.

- api: api-00042-zoq, geração 1790390478058230, arquivo ZIP SHA-256 557f548fd0ba9dcd6f87499d44dd1e6d418bfb95b497687e1849791a4e97e00b. API index.js candidato SHA-256 852d1db041d4daea487ec74840150a2e617ac791e326eb905a9b934de7709e98. Aplicar api-legacy-release.patch e acrescentar legacy-address-list-guard.cjs no diretório da Function.
- lookupClientByPhone: lookupclientbyphone-00024-vex, geração 1787268999751143, ZIP SHA-256 ae3cd1f2c091c23357650192ca13536693f38780d3daf4164c96e350a1184445. Index.js candidato SHA-256 f7515607b4e1b3ef3395fad0fa22cdde270c397ec51faba23e2ca03dd12670b9. Aplicar lookup-legacy-compat.patch.
- Testes focais nos contratos legados usam dados sintéticos. Checkout e integrações de pagamento continuam no fluxo anterior. Não há alteração em Hosting, Entre Lojas ou addClientAddress.
- Rollback seletivo: direcionar 100% do tráfego da API a api-00042-zoq e de lookupclientbyphone a lookupclientbyphone-00024-vex.
