# Meu Streaming — PWA

Catálogo pessoal instalável no Chrome, com reprodução de arquivos privados do Google Drive. A versão Android anterior permanece na branch `modo-apk`.

## Publicar a PWA

Use GitHub Pages com o workflow `.github/workflows/pages.yml` (sem build):

1. Abra https://github.com/fcborges/meu-streaming/settings/pages.
2. Em Build and deployment / Source, selecione GitHub Actions.
3. Em Actions, execute o workflow Publicar Meu Streaming na branch main (Run workflow), caso ainda não tenha sido publicado.
4. Após o deploy bem-sucedido, confirme o endereço exibido em Pages. O endereço padrão é https://fcborges.github.io/meu-streaming/.

Somente a pasta `public` será publicada. O GitHub Pages pode exigir repositório público ou plano elegível; não é necessário compartilhar os vídeos publicamente. O projeto não precisa de Cloudflare, R2, banco de dados, Worker pago nem APK. Os vídeos continuam exclusivamente no Google Drive. A hospedagem e o Drive estão sujeitos às próprias franquias e condições.

## Obter o cliente OAuth Web

1. Abra https://console.cloud.google.com e crie ou selecione um projeto.
2. Habilite a **Google Drive API**.
3. Configure a tela de consentimento OAuth (Google Auth Platform). Para conta pessoal, use público externo em teste e adicione seu e-mail como usuário de teste.
4. Crie um cliente OAuth do tipo **Aplicativo da Web**, não Android. Em origens JavaScript autorizadas, cadastre exatamente a origem HTTPS do GitHub Pages (https://fcborges.github.io, sem caminho ou barra final). Para teste local, adicione http://localhost:8000.
5. Copie somente o **ID do cliente** (terminado em .apps.googleusercontent.com); não copie nem compartilhe o segredo. Abra Ajustes da PWA e cole o ID. Salve e toque em Conectar Google Drive.
6. Selecione a pasta Filmes no navegador de pastas, ou cole o link de uma pasta privada nos Ajustes. O catálogo inclui vídeos diretamente na pasta e nas subpastas; use Atualizar após adicionar arquivos no Google Drive.

O escopo `drive.readonly` é restrito e lê os arquivos que a conta autoriza. A escolha de pasta limita a consulta do aplicativo, não a permissão OAuth. A publicação pública pode exigir verificação Google; o modo de teste é para contas cadastradas. Tokens ficam em memória e a aplicação pode pedir reautorização quando expirarem. O ID OAuth e a pasta são guardados localmente (não é um segredo). O progresso de reprodução fica no navegador, por ID de arquivo; não sincroniza entre dispositivos.

## Reprodução e privacidade

A PWA usa um Service Worker para encaminhar streaming HTTP do endpoint privado `files.get?alt=media`, com autorização Bearer em memória e requisições de intervalo de bytes. Não grava os vídeos no cache nem duplica os arquivos em outro serviço. A chave de acesso nunca é colocada no endereço do vídeo. A abertura de mídia depende da permissão de download, limites do Drive, CORS, codec e conexão. MP4/H.264/AAC é recomendado. Se o player não funcionar, use Abrir no Drive, que mantém as permissões originais. O Service Worker armazena apenas os arquivos estáticos do aplicativo; atualize o nome do cache a cada alteração do shell.

## Instalação

Abra o endereço HTTPS publicado no Chrome Android. No menu, toque em Instalar aplicativo ou Adicionar à tela inicial (quando disponível). A interface também funciona no computador e tablet. A conexão ao Drive requer internet.

## Testes locais

`python3 -m http.server 8000 --directory public` e abra http://localhost:8000.
`node --check public/app.js && node --check public/sw.js`.

A validação em ambiente de teste usa respostas simuladas. A autenticação e reprodução real precisam ser validadas com o cliente OAuth Web e um vídeo privado da conta autorizada.
