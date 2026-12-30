-- Migration 21: familias area/perimetro (4.3, 166 questoes)
-- Aprovada por Yasmim em 30/12/2026. 95 classificadas 8 familias, 71 fila null. Originais intactos.
begin;
do $$ begin
  if (select count(*) from public.questoes) <> 4960 then raise exception 'preflight total'; end if;
  if (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo='4.3') <> 166 then raise exception 'preflight 4.3'; end if;
  if (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo='4.3' and familia_raciocinio_codigo is not null) <> 0 then raise exception 'preflight ja escrito'; end if;
  if (select count(*) from public.liberacoes_simulado) <> 3 then raise exception 'preflight liberacoes'; end if;
end $$;
with dados(chave,idv,cod,nome,conf,passo) as (values
(null,5,'AP2','Retângulo e quadrado','alta','Perímetro do retângulo 12 por 8'),
(null,221,'AP6','Área sombreada/diferença','media','Área branca é o retângulo menos os dois triângulos pretos; razão entre parte e diferença'),
(null,248,'AP8','Cercar, pintar, plantar no contexto','alta','Área do círculo vezes rendimento de 6 mudas por m²'),
(null,308,'AP8','Cercar, pintar, plantar no contexto','alta','Quantidade de pisos: área do salão dividida pela área de cada piso'),
(null,309,'AP3','Triângulo e altura','alta','Área do triângulo com base 21 m e altura perpendicular de 14 m'),
(null,334,'AP5','Figura composta','media','Somar e decompor triângulos e semicírculos/arcos do coração'),
('IFBA-2024-Q15',null,'AP5','Figura composta','media','somar as áreas dos 9 quadrados e do círculo do pictograma'),
('IFBA-2017-Q10',null,'AP6','Área sombreada/diferença','alta','Área do círculo menos a do quadrado inscrito (diagonal igual ao diâmetro)'),
('IFBA-2016-Q25',null,'AP3','Triângulo e altura','media','Polígono regular decomposto em triângulos; apótema é a altura'),
('IFBA-2016-Q26',null,'AP3','Triângulo e altura','media','adjudicado após reconferência cega: pede área do triângulo inscrito; círculo só entrega o diâmetro/hipotenusa'),
('IFBA-2015-Q20',null,'AP3','Triângulo e altura','alta','Losango: OP perpendicular a CD é a altura que decide a área do triângulo OPD'),
('IFBA-2014-Q17',null,'AP4','Círculo e circunferência','alta','Da fração da área do terreno achar o raio do jardim circular e depois o comprimento da circunferência da cerca'),
('IFBA-2013-Q16',null,'AP6','Área sombreada/diferença','alta','Área pedida é o triângulo menos o círculo inscrito'),
('IFPE-2027.1-Q15',null,'AP3','Triângulo e altura','alta','Parte das mudas é um trapézio: achar a base da cerca e a altura de 9 m entre as bases paralelas'),
('IFPE-2020.1-Q14',null,'AP4','Círculo e circunferência','alta','achar o raio do maior círculo inscrito no triângulo retângulo e sua área'),
('IFPE-2019.2-Q15',null,'AP3','Triângulo e altura','alta','Losango de lado 4 e ângulo 120°: achar a altura/diagonais e multiplicar por três'),
('IFPE-2019.1-Q20',null,'AP7','Escala e conversão de unidade de área','alta','Lado pela metade reduz a área a um quarto; energia inversamente proporcional'),
('IFPE-2018.2-Q19',null,'AP3','Triângulo e altura','alta','do semiperímetro sai a base e a altura perpendicular do triângulo isósceles decide a área'),
('IFPE-2018.1-Q11',null,'AP8','Cercar, pintar, plantar no contexto','alta','Comprar caixas: área com 10% a mais dividida pela cerâmica e arredondar para caixas de 8'),
('IFPE-2017.1-Q13',null,'AP6','Área sombreada/diferença','alta','área do retângulo menos as áreas dos 4 círculos molhados'),
('IFPE-2016-Q17',null,'AP8','Cercar, pintar, plantar no contexto','alta','Somar as duas paredes e converter em pacotes de 25 adesivos arredondando para cima'),
('IFPE-2014-Q18',null,'AP5','Figura composta','alta','Somar retângulo em volta da barra com círculo dos dois semicírculos das pontas'),
('IFRN-2023-Q23',null,'AP1','Perímetro × área e unidade','media','Polígono regular sem família própria: perímetro do pentágono é 5 vezes o lado'),
('IFRN-2023-Q24',null,'AP3','Triângulo e altura','media','Hexágono regular decomposto em triângulos equiláteros: a altura do triângulo decide a área (polígono sem família própria)'),
('IFRN-2024-Q25',null,'AP2','Retângulo e quadrado','alta','Área do retângulo 95 por 53; polegada e diagonal são distração'),
('IFRN-2026-Q31',null,'AP6','Área sombreada/diferença','alta','Área de circulação é o retângulo da praça menos o círculo central'),
('IFRN-2011-Q28',null,'AP6','Área sombreada/diferença','alta','Coroa circular: diferença das áreas dos círculos concêntricos'),
('IFRN-2012-Q25',null,'AP6','Área sombreada/diferença','alta','área do terreno retangular menos a área do canteiro circular'),
('IFRN-2013-Q32',null,'AP8','Cercar, pintar, plantar no contexto','alta','Rendimento da tinta: área total das faixas dividida pela cobertura de cada galão'),
('IFRN-2013-Q38',null,'AP2','Retângulo e quadrado','alta','Retângulo ampliado: da área nova e da largura triplicada achar o comprimento a acrescentar'),
('IFRN-2015-Q27',null,'AP7','Escala e conversão de unidade de área','media','converter a área do cartaz de cm² para m² antes de aplicar o preço por m²'),
('IFRN-2015-Q34',null,'AP8','Cercar, pintar, plantar no contexto','alta','Densidade de 5 pessoas por m² e área do campo decidem o número mínimo de campos'),
('IFRN-2015-Q36',null,'AP4','Círculo e circunferência','media','Área do círculo de diâmetro 50 m a plantar, sem rendimento dado no enunciado'),
('IFRN-2015-VC-Q39',null,'AP8','Cercar, pintar, plantar no contexto','alta','Área da sala menos circulação vira número de carteiras a 1 por m²'),
('IFRN-2016-Q33',null,'AP2','Retângulo e quadrado','alta','Área do gato é a área do quadrado formado por todas as peças do tangram'),
('IFRN-2017-Q32',null,'AP2','Retângulo e quadrado','alta','Meio perímetro mais diagonal do retângulo 18 por 21'),
('IFRN-2018-Q27',null,'AP3','Triângulo e altura','alta','Trapézio isósceles: projeção da base menor decide a altura por Pitágoras'),
('IFRN-2019-Q34',null,'AP2','Retângulo e quadrado','alta','Área da base retangular do contêiner, 6 m por 2,4 m'),
('IFRN-2019-Q36',null,'AP8','Cercar, pintar, plantar no contexto','alta','Área do barco dividida pelo rendimento de 1 pessoa a cada 3 m²'),
('IFRN-2020-Q28',null,'AP8','Cercar, pintar, plantar no contexto','alta','área do pátio multiplicada pelo rendimento de 4 pessoas por m²'),
('IFRN-2020-Q30',null,'AP7','Escala e conversão de unidade de área','alta','Ampliação linear de 10 vezes multiplica a área por 100 e ainda converter cm² para m²'),
('IFRN-2022-Q38',null,'AP4','Círculo e circunferência','alta','Área do círculo de diâmetro 600 m, usando o raio'),
('IFSP-2023-B-Q29',null,'AP3','Triângulo e altura','alta','Trapézio isósceles: lado pelo perímetro e altura por Pitágoras com a projeção das bases'),
('IFSP-2025-B-Q18',null,'AP6','Área sombreada/diferença','media','área externa é o trapézio menos o galpão retangular e o gramado é dois terços dela'),
('IFSP-2025-B-Q30',null,'AP4','Círculo e circunferência','alta','Semicírculo com 5% da área do terreno: isolar o raio na fórmula da área semicircular'),
('IFRJ-2022-Q18',null,'AP7','Escala e conversão de unidade de área','alta','Converter as medidas de milímetros para decímetros antes de multiplicar a área'),
('IFRJ-2019-Q19',null,'AP2','Retângulo e quadrado','alta','Diferença entre as áreas de dois retângulos de larguras diferentes'),
('IFRJ-2019-Q24',null,'AP2','Retângulo e quadrado','alta','Retângulo inverso: da área e da relação altura = 1,5 × comprimento achar os lados'),
('IFRS-2015-Q08',null,'AP3','Triângulo e altura','media','Mais próxima: fórmulas de área de triângulo, losango e trapézio nas afirmações'),
('IFRS-2016-Q06',null,'AP1','Perímetro × área e unidade','media','Pedir perímetro e área do mesmo retângulo após achar os lados pelos radicais'),
('IFRS-2017-Q06',null,'AP3','Triângulo e altura','alta','Área do triângulo com base e altura em x igualada a 11 cm²'),
('IFRS-2018-Q05',null,'AP3','Triângulo e altura','media','adjudicado após reconferência cega: área do triângulo obtido dividindo ao meio sucessivamente'),
('IFRS-2019-Q01',null,'AP2','Retângulo e quadrado','alta','Área do quadrado e fração que resta após pintar metades sucessivas'),
('IFRS-2019-Q02',null,'AP1','Perímetro × área e unidade','alta','Pede área e perímetro do mesmo retângulo simples, distinguindo as duas medidas'),
('IFRS-2020-Q05',null,'AP5','Figura composta','media','Figura composta quadrado mais triângulo; somar áreas e contorno sem lado comum'),
('IFRS-2022-Q03',null,'AP3','Triângulo e altura','media','cada canteiro triangular tem um quarto da área do retângulo'),
('IFRS-2023-Q05',null,'AP2','Retângulo e quadrado','alta','Igualar a área do retângulo à área do quadrado para achar x'),
('IFRS-2023-Q09',null,'AP6','Área sombreada/diferença','alta','Área entre circunferência e quadrado inscrito: círculo menos quadrado'),
('IFRS-2024-Q08',null,'AP3','Triângulo e altura','alta','base vezes altura sobre 2 igual a 20 resolve o x'),
('IFRS-2025-Q02',null,'AP8','Cercar, pintar, plantar no contexto','alta','Custo por cm² decide: descontar a moldura e inverter o preço para achar a área e o lado'),
('IFRS-2025-Q05',null,'AP3','Triângulo e altura','media','Mais próxima: perímetro do triângulo equilátero igual a 18, sem altura'),
('IFRS-2025-Q08',null,'AP3','Triângulo e altura','media','losango dos pontos médios com área pelas diagonais igual à metade do retângulo'),
('IFRS-2026-Q04',null,'AP2','Retângulo e quadrado','alta','Retângulo interno com margem de 2 cm: equacionar a área de desenho e achar a altura'),
('IFRS-2027-Q04',null,'AP7','Escala e conversão de unidade de área','media','Achar x pela área do retângulo e converter a área do espaço lúdico para cm² (unidade de área ao quadrado)'),
('IFSC-2017.1-Q09',null,'AP1','Perímetro × área e unidade','media','só perímetro; lados iguais do equilátero dão o sistema e somam-se os três lados'),
('IFSC-2017.2-Q07',null,'AP2','Retângulo e quadrado','alta','Inverso do retângulo: lados a partir do perímetro e da diferença de 5 m; depois a área'),
('IFSC-2019.2-Q10',null,'AP4','Círculo e circunferência','alta','Retângulo que circunscreve meio círculo tem lados 2r e r; de sua área sai r² e a área do círculo'),
('IFSC-2023.1-Q16',null,'AP5','Figura composta','alta','somar x² mais dois retângulos xy mais y² dos quatro canteiros'),
('IFSC-2023.2-Q15',null,'AP8','Cercar, pintar, plantar no contexto','alta','Plantio: 15% da estufa divididos pela área que cada alface ocupa'),
('IFSC-2024.1-Q16',null,'AP4','Círculo e circunferência','media','raio da pizza é o apótema do hexágono e cada pedaço é um sexto do círculo'),
('IFSC-2024.1-ITJ-Q13',null,'AP8','Cercar, pintar, plantar no contexto','alta','Quantidade de peças a comprar com acréscimo de 20% sobre a área do quarto'),
('IFSC-2024.2-Q10',null,'AP6','Área sombreada/diferença','media','Quadrilátero AEFC é a peça quadrada menos o triângulo EBF de catetos 30 cm'),
('IFSC-2025.2-Q09',null,'AP8','Cercar, pintar, plantar no contexto','alta','área útil do trapézio multiplicada pelo rendimento de 1;2 kWh por m²'),
('IFFAR-2012-Q10',null,'AP2','Retângulo e quadrado','alta','Do perímetro e da diferença entre comprimento e largura achar os lados e depois a área'),
('IFSC-2026.2-Q14',null,'AP7','Escala e conversão de unidade de área','alta','Converter hectares para m² e comparar com a área do campo'),
('IFFAR-2014-Q14',null,'AP3','Triângulo e altura','alta','Triângulo retângulo: catetos de 100 m e 60 m são base e altura'),
('IFFAR-2015-Q16',null,'AP5','Figura composta','alta','Somar as partes do canteiro: área do círculo mais a dos nove quadrados'),
('IFFAR-2016-Q11',null,'AP8','Cercar, pintar, plantar no contexto','alta','Área do terreno vezes rendimento de 12 sementes por m²'),
('IFFAR-2020-Q12',null,'AP3','Triângulo e altura','media','hexágono regular sem família própria; decompõe em 6 triângulos equiláteros com altura'),
('IFFAR-2025-Q14',null,'AP2','Retângulo e quadrado','alta','Do perímetro do retângulo achar os lados e depois a área'),
('IFFAR-2025-Q15',null,'AP8','Cercar, pintar, plantar no contexto','alta','do lado do quadrado sai o perímetro e o arame dá duas voltas completas'),
('IFMG-2012-Q14',null,'AP3','Triângulo e altura','media','Relações de área entre triângulos do retângulo por base e altura relativas (ponto médio e diagonais)'),
('IFMG-2013-Q26',null,'AP5','Figura composta','alta','Somar as áreas dos três cômodos retangulares/quadrado da casa'),
('IFMG-2017-Q29',null,'AP4','Círculo e circunferência','media','Setores circulares da corda: semicírculo e quartos de círculo ao contornar os cantos'),
('IFMG-2018-Q25',null,'AP5','Figura composta','media','somar a área do quadrado com as dos triângulos equiláteros sobre os lados'),
('IFMG-2020-Q18',null,'AP8','Cercar, pintar, plantar no contexto','media','Área do trapézio do muro vezes custo de R$ 60 por m²'),
('IFMG-2023-Q24',null,'AP5','Figura composta','alta','Somar as áreas dos três triângulos retângulos com catetos caindo pela metade'),
('IFMG-2023-Q26',null,'AP2','Retângulo e quadrado','media','A diagonal divide o quadrado ao meio: área pastel é metade da área do quadrado de lado 4 m'),
('IFAL-2027-Q33',null,'AP6','Área sombreada/diferença','alta','Diferença entre a área do quadrado circunscrito e a do hexágono inscrito na mesma circunferência'),
('IFAL-2024-MAC-Q29',null,'AP7','Escala e conversão de unidade de área','media','Dobrar o diâmetro multiplica a área do círculo por quatro: escala de área ao quadrado'),
('IFAL-2024-MAC-Q34',null,'AP4','Círculo e circunferência','alta','Área do círculo de diâmetro 80 e a parte de 40% fora da lagoa'),
('IFES-2027-Q21',null,'AP2','Retângulo e quadrado','media','da área 64 sai o lado do quadrado e as medidas do retângulo dobrado ao meio'),
('IFES-2023-2-Q13',null,'AP8','Cercar, pintar, plantar no contexto','alta','Quantidade de pisos a comprar para a sala maior com o mesmo piso da cozinha'),
('IFES-2023-Q21',null,'AP8','Cercar, pintar, plantar no contexto','alta','Perímetro do caminho e do quintal menos trecho AB, dividido pelo espaçamento de 5 m'),
('IFES-2012-Q18',null,'AP2','Retângulo e quadrado','media','Polígono dos pontos médios é um quadrado inclinado de área metade do quadrado maior')
), upd as (
 update public.questoes q set familia_raciocinio_codigo=d.cod, familia_raciocinio_nome=d.nome,
  familia_raciocinio_confianca=d.conf, familia_raciocinio_passo=d.passo
 from dados d
 where q.taxonomia_mat_subassunto_codigo='4.3'
  and ((d.chave is not null and q.chave_estavel=d.chave) or (d.idv is not null and q.id=d.idv))
 returning q.id)
select count(*) as atualizadas from upd;
do $$ begin
  if (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo='4.3' and familia_raciocinio_codigo is not null) <> 95 then raise exception 'post 95'; end if;
  if (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo='4.3' and familia_raciocinio_codigo is null) <> 71 then raise exception 'post 71'; end if;
end $$;
commit;
