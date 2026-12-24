from typing import Any, Literal, overload

from ..base import BrByteAPIBase
from .models.cpe import CPE, CPECombo, CPEExtended
from ..response import Response

class ControllrCPE(BrByteAPIBase):
    @overload
    async def cpe_list(self, body: str, model_return: Literal[True], model_extended: Literal[False] = False) -> Response[CPE]: ...

    @overload
    async def cpe_list(self, body: str, model_return: Literal[True], model_extended: Literal[True]) -> Response[CPEExtended]: ...

    @overload  
    async def cpe_list(self, body: str, model_return: Literal[False] = False, model_extended: bool = False) -> Response[dict[str, Any]]: ...

    async def cpe_list(self, body: str, model_return: bool = False, model_extended: bool = False) -> Response[CPE] | Response[CPEExtended] | Response[dict[str, Any]]:
        response = await self.call_api_post('/aaa_ctl/cpe/list', body)

        if model_return:
            if model_extended:
                return response.cast(CPEExtended)
            else:
                return response.cast(CPE)
        return response
    
    @overload
    async def cpe_list_combo(self, body: str, model_return: Literal[True]) -> Response[CPECombo]: ...

    @overload  
    async def cpe_list_combo(self, body: str, model_return: Literal[False] = False) -> Response[dict[str, Any]]: ...

    async def cpe_list_combo(self, body: str, model_return: bool = False) -> Response[CPECombo] | Response[dict[str, Any]]:
        response = await self.call_api_post('/aaa_ctl/cpe/list_combo', body)
        if model_return:
            return response.cast(CPECombo)
        return response
   
    async def cpe_update(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/aaa_ctl/cpe/update', body)
