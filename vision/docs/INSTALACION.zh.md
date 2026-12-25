# KARUMA Vision 主机安装说明（V0.1）

适用主机：GEEKOM IT13。预计用时约 1 小时。

> **监控只有老板能看。** 主机的管理员密码和录像机密码只由老板保管，不要告诉员工。有主机管理员密码的人，就能拿到录像机密码、看到画面。员工只需要会按电源键重启。

**这一版只做一件事：稳定地连上摄像头，断了自己重连。** 不识别客人，不保存画面，也不会改动预约和收银。

安装顺序：先用模拟画面装好并测试（第 1–4 节），然后连接老板后台（第 5 节），以后再接真实摄像头（第 6 节）。

## 1. 准备

- 主机、显示器、键盘、网线
- 一个 8 GB 以上的 U 盘
- 主机用**网线**接到餐厅路由器，不要用 Wi-Fi

> ⚠️ 安装 Ubuntu 会**清空主机上自带的 Windows**。请确认这是新买的 GEEKOM，**不是收银电脑**。

## 2. 安装系统

1. 在另一台电脑上，从 ubuntu.com 下载 **Ubuntu Server 24.04 LTS**，用 balenaEtcher 或 Rufus 写入 U 盘。
2. U 盘插到主机，开机时按启动菜单键（通常是 F7，以开机画面提示为准），选择 U 盘。
3. 按提示安装，注意三处：
   - 勾选 **Install OpenSSH server**，以后可以在店内网络里远程维护
   - 设一个强密码，只由老板保管，不要告诉员工，也不要发到聊天里
   - 其他软件都不用勾选
4. 进入 BIOS（通常是 Del 键），找到 **Restore on AC Power Loss**（断电后恢复，名称可能略有不同），设为 **Power On**。这样停电来电后主机会自己开机。

安装后设定西班牙时间，并打开系统安全更新：

```bash
sudo timedatectl set-timezone Europe/Madrid
sudo apt update && sudo apt upgrade -y
sudo apt install -y unattended-upgrades
```

## 3. 安装 KARUMA Vision

把仓库里的 `vision` 文件夹复制到主机（U 盘或 scp 都可以），然后：

```bash
cd vision/deploy
sudo ./install.sh
```

脚本会自动装好需要的软件、设置开机自启，并用**三路模拟画面**启动。它不会连接录像机。

## 4. 验收

```bash
karuma-vision status
```

约半分钟内应看到 `3/3 cámaras en línea`（3 路全部在线）。

然后做断电测试：

1. 直接拔掉主机电源，等 10 秒，再插上。
2. 不碰键盘，等 3 分钟。
3. 再运行 `karuma-vision status`，应该还是 3/3。

- [ ] 3 路模拟画面全部在线
- [ ] 网络隔离有效（见下）
- [ ] 断电后主机自己开机，服务自己恢复

**网络隔离测试。** KARUMA Vision 只允许访问录像机，不能访问收银电脑、路由器和外网。

```bash
sudo ./install.sh --probar-red
```

它会自动测试路由器和外网，两行都应显示 `BIEN`（已拦住）。再加上收银电脑的 IP 测一次，例如：

```bash
sudo ./install.sh --probar-red 192.168.1.50
```

这个测试只是看对方有没有回应，不会登录，也不会改动收银电脑。

| 显示 | 意思 |
|---|---|
| `BIEN` | 已拦住，正常 |
| `NO CONCLUYENTE` | 那台设备本来就不回应，换一台设备的 IP 再试 |
| `MAL` | 没拦住，先不要接摄像头 |

**稳定性测试。** 让模拟画面连续运行 24–48 小时，再运行 `karuma-vision status`，应仍是 3/3，重试次数（reintentos）为 0。

## 5. 连接老板后台

连上以后，老板用管理员账号登录后台，在 **Cámaras** 页面就能看到摄像头在不在线。员工账号看不到这一页。**只显示状态，不显示画面。**

```bash
sudo ./conectar.sh
```

屏幕会显示一串"指纹"（Huella，64 个字符）。它不是密码，可以拍照发给维护人员，由维护人员填到后台设置里。真正的钥匙只留在主机上，不会显示。

填好之前，提示 `El panel aún no lo acepta`（后台还不接受）是正常的。

主机每分钟报告一次。超过约 3 分钟没有消息，后台会显示"主机没有消息"。

不想连接了：`sudo ./conectar.sh --desconectar`

## 6. 接入真实摄像头（现在先不要做）

开始之前，必须先完成：

- [ ] V0.0：**老板本人**已用 VLC 确认 2、4、8 通道能看到画面
- [ ] 处理客人画面前的隐私合法性评估已完成
- [ ] 老板明确同意接入

步骤：

1. 在录像机上**新建一个只能看实时画面的账号**，例如 `vision`。不要用 admin。
2. 在路由器上给录像机固定 IP。**不要**把录像机开放到外网。
3. 修改配置：

   ```bash
   sudo cp /etc/karuma-vision/config.rtsp.example.toml /etc/karuma-vision/config.toml
   sudo nano /etc/karuma-vision/config.toml
   ```

   只需要改 `host`（录像机 IP）和 `usuario`（账号名）。

4. 输入录像机密码。输入时屏幕不显示，密码只存在这台主机上。这一步会同时检查配置，并把网络放行到这台录像机：

   ```bash
   sudo ./install.sh --password
   ```

5. 运行 `karuma-vision status` 检查，再做一次第 4 节的网络隔离测试。

`config.toml` 只是草稿。以后每次改了它，都要运行 `sudo ./install.sh --aplicar` 才会生效；没运行之前，服务继续用原来的设置，重启也一样。

想退回模拟画面：

```bash
sudo cp config.simulada.toml /etc/karuma-vision/config.toml
sudo ./install.sh --aplicar
```

## 7. 出问题时

| `status` 显示 | 意思 | 怎么办 |
|---|---|---|
| `en_linea` | 正常 | — |
| `conectando` | 正在连接 | 等半分钟 |
| `reintentando` | 连不上，正在自动重试 | 检查录像机电源、网线和 IP |
| `clave_rechazada` | 账号或密码不对 | 重新执行第 6 节第 4 步 |
| `El servicio no responde` | 服务没有运行 | 看下面的日志 |

密码错误时，程序会停 30 分钟再试，防止录像机锁住账号。**重启主机也不会提前解除**，重新输入密码才会马上重试。

如果看到 `ATENCIÓN: no se pudo guardar el bloqueo`，说明硬盘可能满了或有故障，锁定没有保存下来。**先不要重启**，否则会再次尝试错误密码。

`install.sh` 如果没有成功，最后一行会说明结果：

| 显示 | 意思 |
|---|---|
| `No se ha cambiado nada` | 什么都没改，服务照常 |
| `Se ha vuelto a lo anterior. Todas las cámaras tienen imagen` | 已退回原来的状态，画面正常 |
| `… hay cámaras sin imagen, como antes` | 已退回，但有摄像头没画面，改之前就这样 |
| `… cámaras que tenían imagen y ya no` | 已退回，但原来正常的摄像头没恢复，后面会列出是哪几个，需要检查 |
| `Tampoco funciona lo anterior` | 服务可能已停，请拍下屏幕发给维护人员 |

过程中出现 `Warning: The unit file … changed on disk` 是正常的，不用管，以最后一行为准。

退回时你改的 `config.toml` 会保留，改正后再运行一次就行。

查看日志：

```bash
journalctl -u karuma-vision -n 50
```

其他命令：

```bash
sudo systemctl restart karuma-vision     # 重启服务
sudo ./install.sh                        # 更新；失败会自动退回旧版本
sudo ./install.sh --uninstall            # 卸载（保留配置和密码）
```

店员日常操作请看 [OPERACION.md](OPERACION.md)（西班牙语和中文）。

停掉或卸载这个服务，不影响预约、收银和录像机本身的录像。
