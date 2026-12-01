import os
from pathlib import Path

import grpc
from dotenv import load_dotenv

from generated import product_pb2, product_pb2_grpc


PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")


class ProductServiceClient:
    def __init__(self) -> None:
        host = os.getenv("PRODUCT_SERVICE_HOST", "localhost")
        port = os.getenv("PRODUCT_SERVICE_PORT", "50051")
        self.address = os.getenv("PRODUCT_SERVICE_ADDRESS", f"{host}:{port}")
        self.timeout = float(os.getenv("PRODUCT_SERVICE_TIMEOUT_SECONDS", "3"))
        if self.timeout <= 0:
            raise ValueError("PRODUCT_SERVICE_TIMEOUT_SECONDS must be positive.")
        self._channel = grpc.insecure_channel(self.address)
        self._stub = product_pb2_grpc.ProductServiceStub(self._channel)

    def list_products(self) -> product_pb2.ListProductsResponse:
        return self._stub.ListProducts(
            product_pb2.ListProductsRequest(), timeout=self.timeout
        )

    def close(self) -> None:
        self._channel.close()
