import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { network } from "hardhat";

const { ethers, networkName } = await network.create();
const contractName = "FoodPrintSnapshotVault";
const directory = new URL(`../deployments/${networkName}/`, import.meta.url);

const registryFile = new URL("FoodPrintHashRegistry.json", directory);
const registry = JSON.parse(await readFile(registryFile, "utf8")) as { address?: string };
if (!registry.address) throw new Error(`Chưa có FoodPrintHashRegistry trên ${networkName}; chạy deploy trước.`);

const { chainId } = await ethers.provider.getNetwork();
const contract = await ethers.deployContract(contractName, [registry.address]);
await contract.waitForDeployment();

const deployment = {
  contractName,
  chainId: Number(chainId),
  address: await contract.getAddress(),
  registry: registry.address,
  abi: JSON.parse(contract.interface.formatJson()),
};

await mkdir(directory, { recursive: true });
const output = new URL(`${contractName}.json`, directory);
const temporary = new URL(`.${contractName}-${randomUUID()}.tmp`, directory);
await writeFile(temporary, JSON.stringify(deployment, null, 2) + "\n");
await rename(temporary, output);
console.log(`${contractName} deployed to ${deployment.address} (registry ${registry.address}) on ${networkName} (${chainId})`);
