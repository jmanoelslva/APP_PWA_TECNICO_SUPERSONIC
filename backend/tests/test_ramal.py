from app.routers.campo_rede import ramal_de


def test_ramal_da_cto_sem_hifen():
    assert ramal_de("SPE-CTO5.4") == ramal_de("SPE-H05-06FO-790M") == "SPE-H5"
