// Decide se um lugar das bases abertas é comércio e em qual categoria do aplicativo ele entra.
// O nome do lugar pesa mais que a classificação da base: "Lápis de Cor Papelaria" veio marcada como loja de móveis.
import { BAIRROS } from '../config.js';
import { normalize } from '../util.js';

const bairroNames = new Set(BAIRROS.map((bairro) => normalize(bairro.name)));

// Igrejas, escolas e postos públicos, praças, repartições: fazem parte do bairro, mas não são comércio.
const NOT_BUSINESS = new RegExp('\\b(' + [
    'igreja', 'church', 'paroquia', 'capela', 'basilica', 'templo', 'assembleia de deus', 'ministerio', 'congregacao',
    'comunidade (catolica|crista|evangelica|nossa|sao|santa|matriz)', 'grupo de oracao', 'fraternidade espirita',
    'emef', 'cmei', 'eeefm', 'eeem', 'cei', 'escola municipal', 'escola estadual', 'centro municipal',
    'unidade de saude', 'unidade basica', 'ubs', 'posto de saude', 'pronto atendimento', 'p a de', 'policlinica',
    'centro de atencao psicossocial', 'caps', 'zoonoses', 'pmv', 'prefeitura', 'secretaria', 'conselho', 'cras', 'cajun',
    'policia', 'batalhao', 'delegacia', 'associacao de moradores', 'centro comunitario', 'praca', 'parque', 'residencial',
    'subestacao', 'museu'
].join('|') + ')\\b');

const SKIP_GROUPS = new Set(['cultural_and_historic', 'community_and_government', 'geographic_entities']);
// Exceções dentro dos grupos acima: são negócios de verdade.
const KEEP_TYPES = new Set(['garbage_collection_service', 'recycling_center']);
const SKIP_TYPES = new Set([
    'park', 'beach', 'lake', 'mountain', 'national_park', 'public_plaza', 'stadium_arena', 'sport_field', 'museum',
    'airport', 'atm', 'public_school', 'public_health_clinic', 'political_organization', 'religious_organization',
    'town_hall', 'government_office', 'police_station', 'military_site', 'courthouse'
]);

// Palavras do nome que definem a categoria. A ordem importa: "estética automotiva" é oficina, não salão.
const NAME_HINTS = [
    ['pet', /\bpet\b|petshop|\bracoes\b|\bracao\b|veterinari/],
    ['automotivo', /auto ?pecas|auto ?center|auto ?mecanica|automotiv|oficina|\bmecanica\b|lava ?jato|\bmotos?\b|\bmotors?\b|\bpneus?\b|borracharia|insul?film|\bbaterias?\b|funilaria|posto de combustivel/],
    ['farmacia', /farmacia|drogaria|drograria|\bfarmes\b/],
    ['padaria', /padaria|panificadora|padoca/],
    ['peixaria', /peixaria|pescados?\b|mariscos?\b|\bsiri\b/],
    ['supermercado', /supermercado|mercearia|mercadinho|\bmercado\b|hortifruti|sacolao|quitanda|acougue|casa de carnes?\b|atacad|feira livre|\bnossa rede\b/],
    ['construcao', /materia(l|is) de construcao|\bconstrucao\b|madeireira|vidracaria|\bvidros\b|esquadrias|\btintas\b|ferragens|marmoraria|\bgesso\b/],
    ['casa', /\bmoveis\b|estofados|colchoes|eletrodomesticos|decoracao|utilidades/],
    ['tecnologia', /\bcelulares?\b|informatica|\btech\b|assistencia tecnica|eletronica|\binternet\b|telecom|computador/],
    ['moda', /\bmodas?\b|\broupas?\b|calcados|sapatos|boutique|confeccoes|\bjeans\b|lingerie|\bkids\b|\bjoias\b|semijoias|bijuterias?/],
    ['esporte', /academia|fitness|crossfit|\bcross\b|jiu ?jitsu|muay|artes marciais|pilates|natacao|aquatic|\bnadar\b|\bbikes?\b|bicicletas?|ciclista|futebol|\bsurf\b/],
    ['beleza', /barbearia|barbeiros?\b|barber|\bsalao\b|cabeleireir|\bhair\b|estetica|\bestetic\b|\bunhas\b|\bnails?\b|sobrancelha|depilacao|micropigment|\bbronze\b|beleza|beauty|cosmeticos?\b|perfumaria|tattoo|trancas|podologia|maquiagem|makeup/],
    ['alimentacao', /restaurante|lanchonete|\blanches\b|pizza|hamburgueria|\bburgers?\b|burguer|churrasc|espetaria|espetinho|\bacai\b|sorvete|\bdoces?\b|\bbolos?\b|confeitaria|salgados?\b|marmit|pastel|galeto|moqueca|\bcozinha\b|\bcafe\b|cafeteria|franguinho|delivery|auto servico|self service/],
    ['bar', /\bbar\b|boteco|botequim|butiquim|distribuidora|\badega\b|chopp|cervej|\bdrinks?\b|\bbebidas\b/],
    ['saude', /clinica|odonto|dentista|dermatolog|psicolog|fisioterap|laboratorio|analises clinicas|consultorio|\bdra?\b/],
    ['educacao', /\bescola\b|colegio|\bcursos?\b|\bensino\b|educacional|creche|auto ?escola|\bcfc\b|idiomas|faculdade|\bead\b|reforco escolar/],
    ['servicos', /\bgas\b|agua mineral|serralheria|grafica|chaveiro|funeraria|advocacia|advogad|imoveis|imobiliaria|contabil|cartorio|refrigeracao|turismo|\bfestas\b|cerimonial|eventos|reciclagem/],
    ['outros', /papelaria|floricultura|armarinho|brinquedos|presentes/]
];

// Quando a base não classificou o lugar, só entra se o nome deixar claro que é um negócio.
const GENERIC_SHOP = /\bloja\b|\bshop\b|\bstore\b|multishop|comercial|atelie/;

// Classificação da Overture Maps (tipo mais específico) → categoria do aplicativo.
const TYPE_MAP = {
    grocery_store: 'supermercado', supermarket: 'supermercado', butcher_shop: 'supermercado', farmers_market: 'supermercado',
    convenience_store: 'supermercado', warehouse_club_store: 'supermercado', fruits_and_vegetables: 'supermercado',
    bakery: 'padaria',
    fish_market: 'peixaria', seafood_market: 'peixaria',
    pharmacy: 'farmacia', drugstore: 'farmacia',
    liquor_store: 'bar', food_beverage_distributor: 'bar', brewery: 'bar',
    veterinarian: 'pet', pet_store: 'pet', pet_groomer: 'pet',
    furniture_store: 'casa', appliance_store: 'casa', home_goods_store: 'casa', mattress_store: 'casa', countertop_installation: 'casa',
    building_supply_store: 'construcao', hardware_store: 'construcao', home_improvement_store: 'construcao', glass_and_mirror_sales_service: 'construcao',
    electronics_store: 'tecnologia', mobile_phone_store: 'tecnologia', computer_store: 'tecnologia', it_service_and_computer_repair: 'tecnologia',
    internet_service_provider: 'tecnologia', information_technology_company: 'tecnologia', mobile_phone_repair: 'tecnologia',
    gas_station: 'automotivo', auto_company: 'automotivo',
    sportswear_store: 'moda',
    dance_studio: 'esporte', martial_arts_club: 'esporte',
    beauty_supply_store: 'beleza'
};

// Classificação intermediária da Overture Maps → categoria.
const BASIC_MAP = {
    bar: 'bar', alcoholic_beverage_venue: 'bar',
    food_and_beverage_store: 'supermercado',
    pharmacy_and_drug_store: 'farmacia',
    fashion_and_apparel_store: 'moda',
    personal_or_beauty_service: 'beleza', wellness_service: 'beleza', personal_care_and_beauty_store: 'beleza',
    animal_and_pet_store: 'pet', animal_or_pet_service: 'pet',
    automotive_service: 'automotivo', vehicle_service: 'automotivo', vehicle_dealer: 'automotivo', vehicle_parts_store: 'automotivo', auto_dealer: 'automotivo',
    gym: 'esporte', sporting_goods_store: 'esporte', sport_or_recreation_club: 'esporte', sport_or_fitness_facility: 'esporte', fitness_studio: 'esporte'
};

// Grupo mais amplo da Overture Maps → categoria.
const GROUP_MAP = {
    food_and_drink: 'alimentacao',
    shopping: 'outros',
    health_care: 'saude',
    education: 'educacao',
    lifestyle_services: 'servicos',
    services_and_business: 'servicos',
    travel_and_transportation: 'servicos',
    sports_and_recreation: 'esporte',
    arts_and_entertainment: 'outros',
    lodging: 'outros',
    community_and_government: 'servicos'
};

// Marcações do OpenStreetMap (shop=*, amenity=*, office=*, craft=*) → categoria.
const OSM_MAP = {
    'shop=supermarket': 'supermercado', 'shop=convenience': 'supermercado', 'shop=greengrocer': 'supermercado', 'shop=butcher': 'supermercado',
    'shop=dairy': 'supermercado', 'shop=bakery': 'padaria', 'shop=seafood': 'peixaria', 'shop=alcohol': 'bar', 'shop=beverages': 'bar',
    'shop=clothes': 'moda', 'shop=shoes': 'moda', 'shop=jewelry': 'moda', 'shop=hairdresser': 'beleza', 'shop=beauty': 'beleza', 'shop=cosmetics': 'beleza',
    'shop=pet': 'pet', 'shop=electronics': 'tecnologia', 'shop=mobile_phone': 'tecnologia', 'shop=computer': 'tecnologia',
    'shop=doityourself': 'construcao', 'shop=hardware': 'construcao', 'shop=furniture': 'casa', 'shop=car_repair': 'automotivo',
    'shop=car_parts': 'automotivo', 'shop=motorcycle': 'automotivo', 'shop=tyres': 'automotivo', 'shop=bicycle': 'esporte', 'shop=optician': 'moda',
    'amenity=restaurant': 'alimentacao', 'amenity=fast_food': 'alimentacao', 'amenity=cafe': 'alimentacao', 'amenity=ice_cream': 'alimentacao',
    'amenity=bar': 'bar', 'amenity=pub': 'bar', 'amenity=pharmacy': 'farmacia', 'amenity=clinic': 'saude', 'amenity=dentist': 'saude',
    'amenity=doctors': 'saude', 'amenity=veterinary': 'pet', 'amenity=fuel': 'automotivo', 'amenity=car_wash': 'automotivo',
    'amenity=bank': 'servicos', 'amenity=driving_school': 'educacao', 'amenity=language_school': 'educacao',
    'office=telecommunication': 'tecnologia'
};

function hintOf(clean){
    const hint = NAME_HINTS.find(([, pattern]) => pattern.test(clean));
    return hint ? hint[0] : null;
}

// Devolve { category } ou { skip: motivo }.
export function classify(name, { type = null, basic = null, group = null, fallback = null } = {}){
    const clean = normalize(name);
    if(clean.length < 2){
        return { skip: 'sem nome' };
    }
    if(bairroNames.has(clean) || bairroNames.has(clean.replace(/^bairro /, ''))){
        return { skip: 'nome de bairro' };
    }
    if(NOT_BUSINESS.test(clean)){
        return { skip: 'não é comércio' };
    }
    if(SKIP_TYPES.has(type) || (SKIP_GROUPS.has(group) && !KEEP_TYPES.has(type))){
        return { skip: 'não é comércio' };
    }
    const category = hintOf(clean) || TYPE_MAP[type] || BASIC_MAP[basic] || GROUP_MAP[group] || fallback;
    if(category){
        return { category };
    }
    return GENERIC_SHOP.test(clean) ? { category: 'outros' } : { skip: 'sem categoria' };
}

export function osmCategory(tags){
    for(const key of ['shop', 'amenity', 'office', 'craft']){
        if(tags[key]){
            return OSM_MAP[`${key}=${tags[key]}`] || (key === 'shop' ? 'outros' : key === 'amenity' ? null : 'servicos');
        }
    }
    return null;
}

// Palpite de categoria a partir de um texto livre (usado na planilha, quando a coluna vem vazia ou diferente).
export function guessCategory(value){
    return hintOf(normalize(value));
}
