from pathlib import Path
line = Path('/home/ubuntu/lokli-commerce-mvp/client/src/pages/RetailerHub.tsx').read_text().splitlines()[90]
for pos in (7540, 13504, 15435, 15442):
    print(f'--- {pos} ---')
    print(line[max(0, pos-140):pos+220])
