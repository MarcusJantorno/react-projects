# Base de comércios da Grande São Pedro

Arquivos usados pela importação (`npm run import` ou a aba **Importar** da administração).

| Arquivo | O que é |
| --- | --- |
| `comercios.json` | Comércios reais dos 10 bairros, prontos para entrar no aplicativo. |
| `bairros.json` | Contorno de cada bairro, usado para saber em qual bairro um ponto cai. |

## De onde vêm os dados

- **Overture Maps Foundation**, tema *places* — licença CDLA Permissive 2.0. <https://overturemaps.org>
- **OpenStreetMap** — © colaboradores do OpenStreetMap, licença ODbL. <https://www.openstreetmap.org/copyright>
  Os contornos dos bairros (`bairros.json`) também vêm do OpenStreetMap.

São bases abertas, de uso permitido com o crédito acima. Listas do Google Maps não podem ser copiadas:
os termos de uso proíbem.

## O que entra e o que fica de fora

Entram só os pontos que caem dentro do contorno de um dos 10 bairros, com nome e com confirmação de
existência de pelo menos 50% na Overture Maps. Ficam de fora igrejas, escolas e postos públicos, praças,
repartições e registros repetidos. E-mails não são importados.

Nenhuma base aberta tem **todos** os comércios: entra o que alguém já mapeou. O que faltar entra pela
planilha (aba Importar), pelo cadastro do próprio dono ou pela indicação dos moradores.

## Como atualizar a base

1. Baixe os lugares da Overture Maps na área da região:

   ```bash
   pip install overturemaps
   overturemaps download --bbox=-40.3480,-20.2960,-40.3090,-20.2600 -f geojson --type=place -o lugares.geojson
   ```

2. Baixe os pontos do OpenStreetMap pela Overpass (salve a consulta abaixo em `consulta.txt`):

   ```text
   [out:json][timeout:90];
   (
     nwr["shop"](-20.2960,-40.3480,-20.2600,-40.3090);
     nwr["amenity"~"^(restaurant|fast_food|cafe|bar|pub|ice_cream|pharmacy|clinic|dentist|doctors|veterinary|fuel|car_wash|bank|driving_school|language_school)$"](-20.2960,-40.3480,-20.2600,-40.3090);
     nwr["craft"](-20.2960,-40.3480,-20.2600,-40.3090);
     nwr["office"](-20.2960,-40.3480,-20.2600,-40.3090);
   );
   out center tags;
   ```

   ```bash
   curl --data-urlencode data@consulta.txt https://overpass-api.de/api/interpreter -o osm.json
   ```

3. Gere a base de novo e importe:

   ```bash
   npm run import:prepare -w server -- --overture lugares.geojson --osm osm.json
   npm run import
   ```

   Para incluir também os pontos com menos confirmação, acrescente `--confianca 0.3` no primeiro comando.

Importar de novo não duplica nem apaga nada: quem já está no aplicativo é mantido como está,
inclusive o que o dono mudou depois de assumir o perfil.
